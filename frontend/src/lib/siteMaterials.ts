import type { OpenClientItem, OpenCrewRequest, OpenMaterialOrder, OpenSelectionToOrder, SelectionLink, SiteMaterials, UndecidedMaterial } from '../api/types.ts'
import { clientItemDeadlineText, clientItemDueSoon, clientItemStatusLabels } from './clientItems.ts'
import { remindedRecently } from './clientTodoReminders.ts'
import { crewRequestsAnchor, requestSummary } from './crewRequests.ts'
import { formatShortDate, quantityText } from './format.ts'
import { hasWarning, materialOrderHoldsUpCrew } from './materialOrders.ts'
import { orderDay } from './selectionOrders.ts'
import { daysBetween } from './todos.ts'
import { waitsForVendor } from './vendorAsks.ts'
import { formatDay, addDays } from './dateText.ts'
import { selectionOrdersPath, clientItemsAnchor } from './casePlaces.ts'
import { entryText, selectionTitle, soonDays } from './selectionDecisions.ts'

export const siteMaterialsTitle = '還沒到場的料'

export type MaterialStage = 'choose' | 'order' | 'arrive' | 'crew' | 'client'

export const stageLabels: Record<MaterialStage, string> = {
  choose: '沒選',
  order: '沒下訂',
  arrive: '沒到',
  crew: '師傅要的',
  client: '業主自備',
}

export type SiteMaterial = { key: string; caseId: number; vendor: string; neededOn: string; holdsUp: boolean; late: boolean; waits: boolean } & (
  | { stage: 'choose'; choice: UndecidedMaterial; link?: SelectionLink }
  | { stage: 'order'; selection: OpenSelectionToOrder }
  | { stage: 'arrive'; order: OpenMaterialOrder }
  | { stage: 'crew'; request: OpenCrewRequest }
  | { stage: 'client'; item: OpenClientItem }
)

export type MaterialWhen = 'late' | 'tight' | 'this_week' | 'next_week' | 'later' | 'undated'

export const whenLabels: Record<MaterialWhen, string> = {
  late: '會拖到師傅',
  tight: '快來不及',
  this_week: '這週要用',
  next_week: '下週要用',
  later: '之後要用',
  undated: '還沒排進場日',
}

const startsBy = (day: string, today: string) => day !== '' && day <= today
const soon = (day: string, today: string) => day !== '' && day <= addDays(today, soonDays)

function orderHoldsUp(order: OpenMaterialOrder, today: string): boolean {
  return materialOrderHoldsUpCrew(order, today) || hasWarning(order, 'overdue') || (order.expectedOn === '' && soon(order.crewStartsOn, today))
}

function orderLate(order: OpenMaterialOrder, today: string): boolean {
  if (hasWarning(order, 'overdue') || (order.crewStartsOn !== '' && order.expectedOn > order.crewStartsOn)) {
    return true
  }
  return startsBy(order.crewStartsOn, today) && order.expectedOn !== order.crewStartsOn
}

export function orderedMaterial(order: OpenMaterialOrder, today: string): SiteMaterial {
  return {
    stage: 'arrive',
    key: `order-${order.id}`,
    caseId: order.caseId,
    vendor: order.vendor.trim(),
    neededOn: order.crewStartsOn || order.expectedOn,
    holdsUp: orderHoldsUp(order, today),
    late: orderLate(order, today),
    waits: waitsForVendor(order, today),
    order,
  }
}

export function siteMaterials({ orders, toOrder, undecided, selectionLinks, requests, clientItems }: SiteMaterials, today: string): SiteMaterial[] {
  const links = new Map(selectionLinks.map((link) => [link.caseId, link]))
  return [
    ...undecided.map((choice): SiteMaterial => {
      const link = choice.redo ? undefined : links.get(choice.caseId)
      return { stage: 'choose', key: `choice-${choice.selectionId}`, caseId: choice.caseId, vendor: '', neededOn: choice.crewStartsOn, holdsUp: choice.due, late: startsBy(choice.crewStartsOn, today), waits: remindedLately(link, today), choice, link }
    }),
    ...toOrder.map((selection): SiteMaterial => ({
      stage: 'order',
      key: `selection-${selection.selectionId}`,
      caseId: selection.caseId,
      vendor: selection.vendor.trim(),
      neededOn: selection.crewStartsOn,
      holdsUp: selection.due,
      late: startsBy(selection.crewStartsOn, today),
      waits: false,
      selection,
    })),
    ...orders.map((order) => orderedMaterial(order, today)),
    ...requests.map((request): SiteMaterial => ({
      stage: 'crew',
      key: `request-${request.id}`,
      caseId: request.caseId,
      vendor: '',
      neededOn: request.neededOn,
      holdsUp: request.neededOn === '' || soon(request.neededOn, today),
      late: startsBy(request.neededOn, today),
      waits: false,
      request,
    })),
    ...clientItems.map((item): SiteMaterial => {
      const neededBy = item.neededBy || item.crewStartsOn
      return { stage: 'client', key: `item-${item.id}`, caseId: item.caseId, vendor: '', neededOn: neededBy, holdsUp: clientItemDueSoon({ status: item.status, neededBy }, today), late: startsBy(neededBy, today), waits: false, item }
    }),
  ]
}

export function remindedLately(link: SelectionLink | undefined, today: string): boolean {
  return remindedRecently({ lastRemindedAt: link?.lastRemindedAt ?? undefined }, today)
}

function sundayOf(day: string): string {
  return addDays(day, (7 - new Date(`${day}T00:00:00Z`).getUTCDay()) % 7)
}

export function whenNeeded({ holdsUp, late, neededOn }: Pick<SiteMaterial, 'holdsUp' | 'late' | 'neededOn'>, today: string): MaterialWhen {
  if (holdsUp) {
    return late ? 'late' : 'tight'
  }
  if (neededOn === '') {
    return 'undated'
  }
  const sunday = sundayOf(today)
  if (neededOn <= sunday) {
    return 'this_week'
  }
  return neededOn <= addDays(sunday, 7) ? 'next_week' : 'later'
}

export function groupSiteMaterials(materials: SiteMaterial[], today: string): { when: MaterialWhen; materials: SiteMaterial[] }[] {
  const rank = ({ waits, neededOn }: SiteMaterial) => `${waits ? 1 : 0}${neededOn || '9999-12-31'}`
  return (Object.keys(whenLabels) as MaterialWhen[])
    .map((when) => ({ when, materials: materials.filter((material) => whenNeeded(material, today) === when).sort((a, b) => rank(a).localeCompare(rank(b))) }))
    .filter((group) => group.materials.length > 0)
}

export function firstToHandle(materials: SiteMaterial[], today: string): string | undefined {
  const pressing = groupSiteMaterials(materials, today).find(({ when }) => when === 'late' || when === 'tight')?.materials ?? []
  return pressing.find(({ waits }) => !waits)?.key ?? materials.find(({ holdsUp, waits }) => holdsUp && !waits)?.key
}

export function stageCounts(materials: SiteMaterial[]): { stage: MaterialStage; count: number }[] {
  return (Object.keys(stageLabels) as MaterialStage[])
    .map((stage) => ({ stage, count: materials.filter((material) => material.stage === stage).length }))
    .filter(({ count }) => count > 0)
}

export type NextStep = { text: string; to: string }

export type WaitingRow = { title: string; meta: string; when: string; note: string; step: NextStep }

function crewDay(entry: Pick<UndecidedMaterial, 'trade' | 'crewStartsOn' | 'placement'>): string {
  return entry.crewStartsOn && entryText(entry, entry.crewStartsOn)
}

function lateSuffix(day: string, today: string): string {
  return day < today ? `，已晚 ${daysBetween(day, today)} 天` : ''
}

function choiceRow({ choice, link }: Extract<SiteMaterial, { stage: 'choose' }>, today: string): WaitingRow {
  const { decideBy } = choice
  const decide = decideBy && `${formatDay(decideBy)}${decideBy < today ? '就該決定了' : '前要決定'}`
  const reminded = link?.lastRemindedAt ? `${formatShortDate(link.lastRemindedAt)} 提醒過` : ''
  const state = choice.redo ? '業主都不喜歡' : link ? '等業主選' : '還沒請業主選'
  const text = choice.redo ? '補選項' : link ? '看選材' : '請業主選'
  return {
    title: selectionTitle(choice),
    meta: [choice.caseName, state].join('・'),
    when: [crewDay(choice), decide].filter(Boolean).join('，'),
    note: reminded,
    step: { text, to: `/cases/${choice.caseId}?tab=selections` },
  }
}

function orderNote({ priceUnsigned, previouslyItem }: OpenSelectionToOrder): string {
  if (previouslyItem) {
    return `訂過「${previouslyItem}」，先跟廠商改單`
  }
  return priceUnsigned ? '價差還沒簽' : ''
}

function toOrderRow({ selection }: Extract<SiteMaterial, { stage: 'order' }>, today: string): WaitingRow {
  const needsLeadDays = selection.crewStartsOn !== '' && selection.orderBy === ''
  return {
    title: selectionTitle(selection),
    meta: [selection.caseName, selection.spec, selection.vendor].filter(Boolean).join('・'),
    when: `${orderDay(selection, today).text}${needsLeadDays ? '，還沒填交期' : ''}`,
    note: orderNote(selection),
    step: { text: '下訂', to: selectionOrdersPath(selection.caseId) },
  }
}

function requestRow({ request }: Extract<SiteMaterial, { stage: 'crew' }>, today: string): WaitingRow {
  return {
    title: requestSummary(request),
    meta: [request.caseName, `${request.trade} ${request.requester}`.trim()].join('・'),
    when: request.neededOn ? `${formatDay(request.neededOn)}要${lateSuffix(request.neededOn, today)}` : '等你回覆',
    note: '',
    step: { text: '回師傅', to: `/cases/${request.caseId}#${crewRequestsAnchor}` },
  }
}

function clientItemRow({ item, holdsUp }: Extract<SiteMaterial, { stage: 'client' }>, today: string): WaitingRow {
  return {
    title: `${item.name}${quantityText(item.quantity)}`,
    meta: [item.caseName, `業主自備，${clientItemStatusLabels[item.status]}`].join('・'),
    when: clientItemDeadlineText(item, today) || crewDay(item),
    note: '',
    step: { text: holdsUp ? '催業主' : '看自備品', to: `/cases/${item.caseId}?tab=selections#${clientItemsAnchor}` },
  }
}

export function waitingRow(material: Exclude<SiteMaterial, { stage: 'arrive' }>, today: string): WaitingRow {
  switch (material.stage) {
    case 'choose':
      return choiceRow(material, today)
    case 'order':
      return toOrderRow(material, today)
    case 'crew':
      return requestRow(material, today)
    case 'client':
      return clientItemRow(material, today)
  }
}
