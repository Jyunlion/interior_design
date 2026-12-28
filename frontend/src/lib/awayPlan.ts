import type { AwayAppointment, AwayFollowUp, AwayInstallment, AwayPeriod, AwayPlan, DayRange } from '../api/types.ts'
import { appointmentWhen } from './appointments.ts'
import { installmentPath, materialOrderCasePath, schedulePath } from './casePlaces.ts'
import { addDays, formatDay, formatDayRange } from './dateText.ts'
import { formatMoney } from './format.ts'
import { toCaseClient, toClient, toCrew, toVendor } from './myWords.ts'
import { visitPath } from './todayAgenda.ts'
import { caseTodosAnchor } from './todos.ts'

export const maxAwayDays = 62

export type AwayLine = { key: string; text: string; to: string }
export type AwayPerson = { person: string; name: string; lines: AwayLine[]; message: string }

function lead(range: DayRange): string {
  return `跟您說一聲，我 ${formatDayRange(range.startsOn, range.endsOn)}不在`
}

export function backOn(range: DayRange): string {
  return formatDay(addDays(range.endsOn, 1))
}

function grouped<T>(items: T[], keyOf: (item: T) => string): [string, T[]][] {
  const groups = new Map<string, T[]>()
  for (const item of items) {
    const key = keyOf(item)
    groups.set(key, [...(groups.get(key) ?? []), item])
  }
  return [...groups]
}

const bulleted = (lines: string[]) => lines.map((line) => `・${line}`).join('\n')

function visitText(visit: AwayAppointment): string {
  return `${appointmentWhen(visit)} ${visit.title}`
}

function billingText({ name, amount, on, ready }: AwayInstallment): string {
  return `${ready ? '' : '大約 '}${formatDay(on)}可以請款：${name} ${formatMoney(amount)}`
}

export function clientAwayMessage(range: DayRange, visits: AwayAppointment[], billing: AwayInstallment[]): string {
  const [first] = [...visits, ...billing]
  const paragraphs = [`${lead(range)}，回訊息會比較慢。`]
  if (visits.length > 0) {
    paragraphs.push(`那幾天約好的要跟您改時間：\n${bulleted(visits.map((visit) => (visit.intakeId ? visitText(visit) : `「${visit.caseName}」${visitText(visit)}`)))}\n再跟我說您哪天方便，${backOn(range)}之後都可以。`)
  }
  if (billing.length > 0) {
    paragraphs.push(`「${first.caseName}」的${billing.map(({ name, amount }) => `「${name}」${formatMoney(amount)}`).join('、')}，我${backOn(range)}回來再傳請款給您。`)
  }
  const body = paragraphs.join('\n')
  return visits.some(({ intakeId }) => intakeId) ? toClient(first.clientName, body) : toCaseClient({ name: first.caseName, clientName: first.clientName }, body)
}

export function visitedBy({ intakeId, caseId }: Pick<AwayAppointment, 'intakeId' | 'caseId'>): string {
  return intakeId ? `intake:${intakeId}` : `case:${caseId}`
}

export function awayClients(plan: AwayPlan): AwayPerson[] {
  const entries = [...plan.appointments.map((visit) => ({ visit, billing: null })), ...plan.installments.map((billing) => ({ visit: null, billing }))]
  return grouped(entries, ({ visit, billing }) => (visit ? visitedBy(visit) : `case:${billing.caseId}`)).map(([person, group]) => {
    const visits = group.flatMap(({ visit }) => visit ?? [])
    const billing = group.flatMap((entry) => entry.billing ?? [])
    const { caseName } = visits[0] ?? billing[0]
    return {
      person,
      name: visits[0]?.intakeId ? `新客 ${caseName}` : `${caseName} 業主`,
      lines: [
        ...visits.map((visit) => ({ key: `visit-${visit.id}`, text: `${visitText(visit)}${visit.moving ? '・約新時間' : ''}`, to: visitPath(visit) })),
        ...billing.map((item) => ({ key: `billing-${item.milestoneId}`, text: billingText(item), to: installmentPath(item.caseId, item.milestoneId) })),
      ],
      message: clientAwayMessage(plan, visits, billing),
    }
  })
}

export function awayOtherClients(plan: AwayPlan): AwayPerson[] {
  return plan.otherClients.map(({ caseId, caseName, clientName }) => ({
    person: `case:${caseId}`,
    name: `${caseName} 業主`,
    lines: [],
    message: toCaseClient({ name: caseName, clientName }, `${lead(plan)}，回訊息會比較慢。「${caseName}」的工地照排好的日子進行，有急事請直接打電話給我。`),
  }))
}

export function awayCrews(plan: AwayPlan): AwayPerson[] {
  return grouped(plan.crews, ({ crewName, assignmentId }) => (crewName.trim() ? `crew:${crewName.trim()}` : `visit:${assignmentId}`)).map(([person, visits]) => {
    const { crewName, trade } = visits[0]
    return {
      person,
      name: crewName.trim() || `${trade}（未填師傅）`,
      lines: visits.map((visit) => ({ key: `crew-${visit.assignmentId}`, text: `${visit.caseName}・${visit.trade} ${formatDayRange(visit.from, visit.to)}`, to: schedulePath(visit.caseId, visit.assignmentId) })),
      message: toCrew(
        crewName,
        `${lead(plan)}，工地照排好的日子做：\n${bulleted(visits.map((visit) => `「${visit.caseName}」${visit.trade} ${formatDayRange(visit.from, visit.to)}`))}\n有狀況先傳 LINE 和照片給我，急的請直接打電話。`,
      ),
    }
  })
}

export function awayVendors(plan: AwayPlan): AwayPerson[] {
  return grouped(plan.deliveries, ({ vendor, orderId }) => (vendor.trim() ? `vendor:${vendor.trim()}` : `order:${orderId}`)).map(([person, orders]) => {
    const vendor = orders[0].vendor.trim()
    return {
      person,
      name: vendor || '未填廠商',
      lines: orders.map((order) => ({ key: `order-${order.orderId}`, text: `${formatDay(order.on)}到貨：${order.caseName}・${order.item}`, to: materialOrderCasePath(order.caseId) })),
      message: vendor
        ? toVendor(vendor, `${lead(plan)}，那幾天會到的貨：\n${bulleted(orders.map((order) => `「${order.caseName}」${order.item} ${formatDay(order.on)}`))}\n我沒辦法到現場點收，送貨前請先跟我確認誰收，或改到${backOn(plan)}之後再送。`)
        : '',
    }
  })
}

const followUpWords: Record<AwayFollowUp['kind'], (title: string) => string> = {
  todo: (title) => title,
  design: (title) => `設計進度：${title}`,
  payment: (title) => `付款期限：${title}`,
  deposit: (title) => `押金該退了：${title}`,
  warranty: () => '保固快到期，回訪業主',
}

const followUpPaths: Record<AwayFollowUp['kind'], (item: AwayFollowUp) => string> = {
  todo: ({ caseId }) => `/cases/${caseId}#${caseTodosAnchor}`,
  design: ({ caseId }) => `/cases/${caseId}?tab=design`,
  payment: ({ caseId, id }) => installmentPath(caseId, id),
  deposit: ({ caseId }) => `/cases/${caseId}?tab=deposits`,
  warranty: ({ caseId }) => `/cases/${caseId}`,
}

export function awayFollowUpLine(item: AwayFollowUp): AwayLine {
  return { key: `${item.kind}-${item.id}`, text: `${formatDay(item.on)} ${item.caseName}・${followUpWords[item.kind](item.title)}`, to: followUpPaths[item.kind](item) }
}

export function sortedPeriods(periods: AwayPeriod[], today: string): { ahead: AwayPeriod[]; past: AwayPeriod[] } {
  const byStart = (a: AwayPeriod, b: AwayPeriod) => a.startsOn.localeCompare(b.startsOn)
  return { ahead: periods.filter(({ endsOn }) => endsOn >= today).sort(byStart), past: periods.filter(({ endsOn }) => endsOn < today).sort((a, b) => byStart(b, a)) }
}
