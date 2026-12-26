import type { CashFlow, CashFlowItem, CashFlowKind, NotIncludedAmount, UndatedOutgoing } from '../api/types.ts'
import { bareAmount } from './cashBalance.ts'
import { itemLink, itemTitle, type CashFlowMode } from './cashFlow.ts'
import type { CashOutlook, DayBalance } from './cashPicture.ts'
import { tradeName } from './caseProfit.ts'
import { monthDay } from './dateText.ts'
import { formatNearDate } from './format.ts'
import { materialOrdersAnchor } from './materialOrders.ts'
import { nextCaseItems, totalsOf, type NextCase } from './nextCase.ts'
import { addDays } from './schedule.ts'

export type TrialAdded = { direction: 'in' | 'out'; label: string }

export type TrialChange = { key: string; on?: string | null; amount?: number; added?: TrialAdded; nextCase?: NextCase }

export type TrialSource = 'scheduled' | 'left_out' | 'added' | 'next_case'

export type TrialEntry = {
  key: string
  source: TrialSource
  item: CashFlowItem
  title: string
  baseOn: string | null
  baseAmount: number
  on: string | null
  amount: number
  changed: boolean
  change?: TrialChange
  lead: { to: string; label: string } | null
}

export type TrialRecord = CashFlowItem | NotIncludedAmount | UndatedOutgoing

export type TriedCase = { change: TrialChange; plan: NextCase; items: CashFlowItem[] }

export type TrialResult = { flow: CashFlow; entries: Map<TrialRecord, TrialEntry>; changed: TrialEntry[]; nextCase: TriedCase | null }

export const nextCaseKey = 'next-case'

const leadLabels: Record<CashFlowKind, string> = {
  receivable: '提醒業主或改期限',
  retention: '去請款',
  billing_ready: '去請款',
  milestone: '看這一期',
  payable: '看這筆支出',
  crew_claim: '核對師傅請款',
  crew_agreed: '看排程與工錢',
  crew: '看排程與工錢',
  material: '看訂料',
  deposit: '看押金',
  client_refund: '看結算',
  studio_cost: '改工作室開銷',
  advance: '看代墊款',
  archived_case: '看這案的帳',
}

type Base = Pick<TrialEntry, 'source' | 'item' | 'baseOn' | 'lead'> & { name: string; record: TrialRecord }

function plainItem(fields: Pick<CashFlowItem, 'direction' | 'kind' | 'caseId' | 'caseName' | 'label' | 'amount'> & Partial<CashFlowItem>): CashFlowItem {
  return { on: '', originalOn: '', estimated: false, overdue: false, ...fields }
}

function leadOf(item: CashFlowItem): TrialEntry['lead'] {
  return { to: itemLink(item), label: leadLabels[item.kind] }
}

function recordName({ kind, caseId, label, milestoneId, studioCostId }: CashFlowItem | NotIncludedAmount, day = ''): string {
  return milestoneId ? `installment/${milestoneId}` : [kind, caseId, studioCostId ?? 0, label, day].join('/')
}

function basesOf(flow: CashFlow): Base[] {
  const scheduled = flow.weeks.flatMap(({ items }) => items).map((item): Base => ({ record: item, item, source: 'scheduled', baseOn: item.on, lead: leadOf(item), name: recordName(item, item.originalOn) }))
  const leftOut = flow.notIncluded.map((left): Base => {
    const { direction, kind, caseId, caseName, label, amount, milestoneId, studioCostId, on } = left
    const item = plainItem({ direction, kind, caseId, caseName, label, amount, milestoneId, studioCostId })
    return { record: left, item, source: 'left_out', baseOn: on || null, lead: leadOf(item), name: recordName(left, on) }
  })
  const undated = flow.undatedOut.map((left): Base => {
    const { caseId, caseName, trade, amount, reason } = left
    const waitsForDelivery = reason === 'no_arrival_day'
    const item = plainItem({ direction: 'out', kind: waitsForDelivery ? 'material' : 'crew', caseId, caseName, label: tradeName(trade), amount })
    const to = waitsForDelivery ? `/cases/${caseId}?tab=selections#${materialOrdersAnchor}` : `/cases/${caseId}?tab=schedule`
    return { record: left, item, source: 'left_out', baseOn: null, lead: { to, label: waitsForDelivery ? '填到貨日' : '看排程與工錢' }, name: ['undated', caseId, trade, reason].join('/') }
  })
  return [...scheduled, ...leftOut, ...undated]
}

function addedEntry(change: TrialChange, { direction, label }: TrialAdded): TrialEntry {
  const { key, on = null, amount = 0 } = change
  const item = plainItem({ direction, kind: direction === 'in' ? 'receivable' : 'payable', caseId: 0, caseName: '', label, amount })
  return { key, source: 'added', item, title: label, baseOn: null, baseAmount: 0, on, amount, changed: true, change, lead: null }
}

function triedCase(changes: TrialChange[], today: string): TriedCase | null {
  const change = changes.find(({ nextCase }) => nextCase)
  return change?.nextCase ? { change, plan: change.nextCase, items: nextCaseItems(change.nextCase, today) } : null
}

function nextCaseEntry(item: CashFlowItem, index: number, { change }: TriedCase): TrialEntry {
  return { key: `${nextCaseKey}/${index}`, source: 'next_case', item, title: itemTitle(item), baseOn: null, baseAmount: 0, on: item.on, amount: item.amount, changed: true, change, lead: null }
}

function entriesOf(flow: CashFlow, changes: TrialChange[]): Map<TrialRecord, TrialEntry> {
  const changeOf = new Map(changes.map((change) => [change.key, change]))
  const seen = new Map<string, number>()
  const entries = new Map<TrialRecord, TrialEntry>()
  for (const { record, item, source, baseOn, lead, name } of basesOf(flow)) {
    const times = seen.get(name) ?? 0
    seen.set(name, times + 1)
    const key = times === 0 ? name : `${name}#${times}`
    const change = changeOf.get(key)
    const on = change?.on === undefined ? baseOn : change.on
    const amount = change?.amount ?? item.amount
    entries.set(record, { key, source, item, title: itemTitle(item), baseOn, baseAmount: item.amount, on, amount, changed: on !== baseOn || amount !== item.amount, change, lead })
  }
  return entries
}

export function inWindow({ on }: Pick<TrialEntry, 'on'>, { today, until }: Pick<CashFlow, 'today' | 'until'>): boolean {
  return on !== null && on >= today && on <= until
}

export function applyTrial(flow: CashFlow, changes: TrialChange[]): TrialResult {
  const base = entriesOf(flow, changes)
  const added = changes.flatMap((change) => (change.added ? [addedEntry(change, change.added)] : []))
  const nextCase = triedCase(changes, flow.today)
  const taken = nextCase?.plan.on ? nextCase.items.map((item, index) => nextCaseEntry(item, index, nextCase)) : []
  const entries = new Map(base)
  const placed: CashFlowItem[] = []
  for (const entry of [...base.values(), ...added, ...taken]) {
    if (!inWindow(entry, flow)) {
      continue
    }
    const item = entry.changed ? { ...entry.item, on: entry.on ?? '', amount: entry.amount } : entry.item
    entries.set(item, entry)
    placed.push(item)
  }
  const ordered = placed.toSorted((a, b) => a.on.localeCompare(b.on))
  const stillOut = (record: TrialRecord) => {
    const entry = base.get(record)
    return !entry || !inWindow(entry, flow)
  }
  const weeks = flow.weeks.map((week) => {
    const items = ordered.filter(({ on }) => on >= week.start && on <= week.end)
    return { ...week, ...totalsOf(items), items }
  })
  return {
    flow: { ...flow, ...totalsOf(placed), weeks, notIncluded: flow.notIncluded.filter(stillOut), undatedOut: flow.undatedOut.filter(stillOut) },
    entries,
    changed: [...base.values(), ...added].filter(({ changed }) => changed),
    nextCase,
  }
}

export function withChange(changes: TrialChange[], change: TrialChange): TrialChange[] {
  return changes.some(({ key }) => key === change.key) ? changes.map((other) => (other.key === change.key ? change : other)) : [...changes, change]
}

export function changeOf({ key, baseOn, baseAmount }: TrialEntry, on: string | null, amount: number): TrialChange {
  return { key, ...(on !== baseOn && { on }), ...(amount !== baseAmount && { amount }) }
}

export function trialDay(on: string, until: string): string {
  return on <= until ? monthDay(on) : formatNearDate(on)
}

export type QuickMove = { label: string; on: string | null }

export function quickDays(today: string): { label: string; on: string }[] {
  return [
    { label: '一週後', on: addDays(today, 7) },
    { label: '兩週後', on: addDays(today, 14) },
    { label: '一個月後', on: addDays(today, 30) },
  ]
}

export function quickMoves({ source, baseOn, item }: Pick<TrialEntry, 'source' | 'baseOn' | 'item'>, today: string): QuickMove[] {
  if (source !== 'scheduled' || baseOn === null) {
    return quickDays(today)
  }
  const verb = item.direction === 'in' ? '收' : '付'
  const weekEarlier = addDays(baseOn, -7)
  const earlier = weekEarlier < today ? { label: `今天${verb}`, on: today } : { label: '早一週', on: weekEarlier }
  return [...(baseOn > today ? [earlier] : []), { label: '晚一週', on: addDays(baseOn, 7) }, { label: '晚兩週', on: addDays(baseOn, 14) }, { label: `不${verb}了`, on: null }]
}

export function changeText({ source, baseOn, baseAmount, on, amount, item, ...entry }: TrialEntry, flow: Pick<CashFlow, 'today' | 'until' | 'days'>, mode: CashFlowMode): string {
  const verb = item.direction === 'in' ? '收' : '付'
  if (on === null) {
    return baseOn === null ? '還沒排日期' : `不${verb}了，原本 ${trialDay(baseOn, flow.until)}`
  }
  const day = trialDay(on, flow.until)
  const when = baseOn !== null && baseOn !== on ? `${trialDay(baseOn, flow.until)} → ${day} ${verb}` : `${day} ${verb}`
  return [
    source === 'added' ? `加的，${when}` : when,
    source !== 'added' && amount !== baseAmount && `原本 ${bareAmount(baseAmount)}`,
    !inWindow({ ...entry, on }, flow) && `超出 ${flow.days} 天，圖上沒有`,
    item.estimated && mode === 'confirmed' && '是估計的，「只看確定」不算',
  ]
    .filter(Boolean)
    .join('；')
}

type Forecast = { days: DayBalance[]; outlook: CashOutlook }

function compared(difference: number): string {
  return `${difference > 0 ? '多' : '少'} ${bareAmount(Math.abs(difference))}`
}

function shortChange(before: number | null, after: number | null, days: DayBalance[], lowMoved: boolean): string {
  if (after === null) {
    return before !== null ? '不會不夠了' : lowMoved ? '還是都夠付' : ''
  }
  const from = after === 0 ? '今天起不夠' : `${monthDay(days[after].on)} 起不夠`
  if (before === null) {
    return from
  }
  return before === after ? `一樣 ${from}` : `${after > before ? '晚' : '早'} ${Math.abs(after - before)} 天不夠`
}

export function trialDifference(before: Forecast, after: Forecast, known: boolean): string {
  if (before.days.every(({ balance }, index) => balance === after.days[index].balance)) {
    return '和原本一樣'
  }
  const low = after.days[after.outlook.lowest].balance - before.days[before.outlook.lowest].balance
  const last = after.days.length - 1
  const atTheEnd = after.days[last].balance - before.days[last].balance
  const sameShortage = !known || before.outlook.firstShort === after.outlook.firstShort
  const parts = [
    low === 0 ? '最低點不變' : `最低點${compared(low)}`,
    low === 0 && sameShortage && atTheEnd !== 0 ? `到 ${monthDay(after.days[last].on)} ${compared(atTheEnd)}` : known && shortChange(before.outlook.firstShort, after.outlook.firstShort, after.days, low !== 0),
  ]
  return parts.filter(Boolean).join('，')
}

const reach = 3

export function nearestMoneyDay(days: DayBalance[], index: number): number {
  const near = days.flatMap(({ moneyIn, moneyOut }, day) => (moneyIn + moneyOut > 0 && Math.abs(day - index) <= reach ? [day] : []))
  return near.length === 0 ? index : near.reduce((best, day) => (Math.abs(day - index) < Math.abs(best - index) ? day : best))
}
