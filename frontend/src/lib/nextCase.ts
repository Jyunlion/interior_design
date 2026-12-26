import type { CaseHabits, CashFlow, CashFlowItem, HabitInstallment, WorkloadOffer, WorkloadRow } from '../api/types.ts'
import { bareAmount } from './cashBalance.ts'
import type { CashOutlook, DayBalance } from './cashPicture.ts'
import { monthDay } from './dateText.ts'
import { unbrokenMoney } from './format.ts'
import { splitPresets } from './milestoneSplit.ts'
import { addDays } from './schedule.ts'

export const usualTrialDays = 60
export const nextCaseDays = 182

const paymentDueDays = 7
const payEveryDays = 14
const usualWarrantyMonths = 12
const whole = 1000
const evenWithin = 10

export type NextCase = {
  name: string
  row: string | null
  caseId: number | null
  total: number
  startOn: string
  weeks: number
  costPercent: number
  installments: HabitInstallment[]
  paid: Pick<CaseHabits, 'materialPermille' | 'crewPaid' | 'materialPaid'>
  sources: PlanSources
  basis: string[]
  notBefore: string | null
  finishMonth: string | null
  on: boolean
}

export function rowKey({ kind, id }: Pick<WorkloadRow, 'kind' | 'id'>): string {
  return `${kind}-${id}`
}

export function tryNextCasePath(row = 'new'): string {
  return `/money/cash-flow?try=${row}`
}

export function finishDay({ startOn, weeks }: Pick<NextCase, 'startOn' | 'weeks'>): string {
  return addDays(startOn, weeks * 7 - 1)
}

export function addMonths(isoDate: string, months: number): string {
  const [year, month, day] = isoDate.split('-').map(Number)
  const last = new Date(Date.UTC(year, month - 1 + months + 1, 0)).getUTCDate()
  return new Date(Date.UTC(year, month - 1 + months, Math.min(day, last))).toISOString().slice(0, 10)
}

function splitByShares(total: number, shares: number[]): number[] {
  const sum = shares.reduce((all, share) => all + share, 0)
  let soFar = 0
  let given = 0
  return shares.map((share) => {
    soFar += share
    const upTo = sum > 0 ? Math.round((total * soFar) / sum) : 0
    const amount = upTo - given
    given = upTo
    return amount
  })
}

function comesAfterWarranty({ name, retentionMonths }: HabitInstallment): boolean {
  return retentionMonths > 0 || name.includes('保固')
}

export function receipts(next: NextCase, today: string): CashFlowItem[] {
  const span = next.weeks * 7 - 1
  const during = next.installments.filter((installment) => !comesAfterWarranty(installment))
  const amounts = splitByShares(next.total, next.installments.map(({ sharePermille }) => sharePermille))
  let lastAsked = ''
  return next.installments.map((installment, index) => {
    let asked: string
    if (comesAfterWarranty(installment)) {
      asked = addMonths(finishDay(next), installment.retentionMonths || usualWarrantyMonths)
    } else {
      const place = installment.atPermille ?? (during.length > 1 ? (during.indexOf(installment) * whole) / (during.length - 1) : 0)
      const day = addDays(next.startOn, Math.round((span * place) / whole))
      asked = [day, today, lastAsked].sort()[2]
      lastAsked = asked
    }
    const on = comesAfterWarranty(installment) ? asked : addDays(asked, paymentDueDays)
    return itemOf(next, { on, originalOn: asked, direction: 'in', kind: 'milestone', label: installment.name, amount: amounts[index] })
  })
}

function paidAt(curve: number[], place: number): number {
  const step = Math.min(curve.length - 2, Math.floor((place * (curve.length - 1)) / whole))
  const width = whole / (curve.length - 1)
  return curve[step] + ((curve[step + 1] - curve[step]) * (place - step * width)) / width
}

function payments(next: NextCase, today: string, total: number, curve: number[], kind: 'crew' | 'material', label: string): CashFlowItem[] {
  const finish = finishDay(next)
  const span = next.weeks * 7 - 1
  const times = Math.max(1, Math.ceil(span / payEveryDays))
  const days = Array.from({ length: times }, (_, index) => Math.min(span, (index + 1) * payEveryDays))
  const upTo = [...days.map((day) => ({ on: addDays(next.startOn, day), sum: Math.round((total * paidAt(curve, (day * whole) / span)) / whole / 1000) * 1000 })), { on: addDays(finish, payEveryDays), sum: total }]
  return upTo.flatMap(({ on, sum }, index) => {
    const amount = Math.min(sum, total) - (index === 0 ? 0 : Math.min(upTo[index - 1].sum, total))
    return amount > 0 ? [itemOf(next, { on: on < today ? today : on, originalOn: on, direction: 'out', kind, label, amount })] : []
  })
}

function itemOf(next: NextCase, fields: Pick<CashFlowItem, 'on' | 'originalOn' | 'direction' | 'kind' | 'label' | 'amount'>): CashFlowItem {
  return { ...fields, caseId: 0, caseName: next.name, estimated: false, overdue: false }
}

export function nextCaseItems(next: NextCase, today: string): CashFlowItem[] {
  const cost = Math.round((next.total * next.costPercent) / 100)
  const materials = Math.round((cost * next.paid.materialPermille) / whole / 1000) * 1000
  return [
    ...receipts(next, today),
    ...payments(next, today, cost - materials, next.paid.crewPaid, 'crew', materials > 0 ? '工錢' : '工錢和材料'),
    ...payments(next, today, materials, next.paid.materialPaid, 'material', '材料'),
  ].filter(({ amount }) => amount > 0)
}

const plannedKinds: readonly string[] = ['milestone', 'crew', 'material', 'crew_agreed']

export function withoutPlanOf(flow: CashFlow, caseId: number | null): CashFlow {
  if (caseId === null) {
    return flow
  }
  const kept = ({ caseId: owner, kind }: Pick<CashFlowItem, 'caseId' | 'kind'>) => owner !== caseId || !plannedKinds.includes(kind)
  const others = (record: { caseId: number }) => record.caseId !== caseId
  const weeks = flow.weeks.map((week) => {
    const items = week.items.filter(kept)
    return items.length === week.items.length ? week : { ...week, items, ...totalsOf(items) }
  })
  return {
    ...flow,
    ...totalsOf(weeks.flatMap(({ items }) => items)),
    weeks,
    notIncluded: flow.notIncluded.filter((left) => kept(left) || left.reason === 'not_billed'),
    undatedOut: flow.undatedOut.filter(others),
    missingCosts: flow.missingCosts.filter(others),
  }
}

export function totalsOf(items: CashFlowItem[]): Pick<CashFlow, 'confirmedIn' | 'estimatedIn' | 'confirmedOut' | 'estimatedOut'> {
  const total = (direction: 'in' | 'out', estimated: boolean) => items.filter((item) => item.direction === direction && item.estimated === estimated).reduce((sum, { amount }) => sum + amount, 0)
  return { confirmedIn: total('in', false), estimatedIn: total('in', true), confirmedOut: total('out', false), estimatedOut: total('out', true) }
}

export function splitText(installments: Pick<HabitInstallment, 'sharePermille'>[]): string {
  const shares = installments.map(({ sharePermille }) => sharePermille)
  const even = shares.length > 1 && Math.max(...shares) - Math.min(...shares) <= evenWithin
  return `${shares.length} 期${even ? '平均' : ` ${shares.map((share) => Math.round(share / 10)).join('/')}`}`
}

export type SplitChoice = { key: string; from: SplitFrom; label: string; installments: HabitInstallment[] }

export function splitChoices({ installments, installmentCases }: Pick<CaseHabits, 'installments' | 'installmentCases'>, offer?: WorkloadOffer): SplitChoice[] {
  const quoted = offer?.installments ?? []
  const quotedShares = splitByShares(whole, quoted.map(({ amount }) => Math.max(0, amount)))
  const fromQuote = quoted.map(({ name, retentionMonths }, index) => ({ name, retentionMonths, sharePermille: quotedShares[index], atPermille: null }))
  const learnt = installmentCases > 0
  const presets = splitPresets.map(({ key, steps }): SplitChoice => {
    const split = steps.map(({ name, percent }) => ({ name, sharePermille: percent * 10, atPermille: null, retentionMonths: 0 }))
    return { key, from: 'usual', label: splitText(split), installments: split }
  })
  return [
    ...(fromQuote.length > 0 ? [{ key: 'offer', from: 'offer' as const, label: `照報價 ${splitText(fromQuote)}`, installments: fromQuote }] : []),
    ...(learnt ? [{ key: 'habit', from: 'cases' as const, label: `你常用的 ${splitText(installments)}`, installments }] : []),
    ...presets.toSorted((a, b) => Number(b.key === 'four') - Number(a.key === 'four')),
  ]
}

export function suggestedStart(row: WorkloadRow, weeks: number, today: string): string | null {
  if (row.buildFrom) {
    return row.buildFrom < today ? today : row.buildFrom
  }
  if (!row.finishMonth) {
    return null
  }
  const start = addDays(addDays(addMonths(`${row.finishMonth}-01`, 1), -1), 1 - weeks * 7)
  return start < today ? today : start
}

export function weeksOf({ buildFrom, buildTo }: Pick<WorkloadRow, 'buildFrom' | 'buildTo'>, usual: number): number {
  const days = buildFrom && buildTo ? Math.round((Date.parse(buildTo) - Date.parse(buildFrom)) / 86400000) + 1 : 0
  return days > 0 ? Math.ceil(days / 7) : usual
}

export function offerText({ name, offer }: WorkloadRow): string {
  const bases: Record<WorkloadOffer['basis'], string> = { quote: '報價', estimate: '概算', budget: '預算' }
  return [name || '未命名的新客', offer && `${bases[offer.basis]} ${bareAmount(offer.total)}`].filter(Boolean).join('・')
}

export type CostFrom = 'offer' | 'cases' | 'target' | 'typed'
export type WeeksFrom = 'dates' | 'cases' | 'usual' | 'typed'
export type SplitFrom = 'offer' | 'cases' | 'usual'
export type PlanSources = { cost: CostFrom; weeks: WeeksFrom; split: SplitFrom }

export function weeksFrom({ weekCases }: Pick<CaseHabits, 'weekCases'>, row?: Pick<WorkloadRow, 'buildFrom' | 'buildTo'>): WeeksFrom {
  return row?.buildFrom && row.buildTo ? 'dates' : weekCases > 0 ? 'cases' : 'usual'
}

export function costOf(habits: Pick<CaseHabits, 'costPercent' | 'costCases'>, offer?: WorkloadOffer): { percent: number; from: CostFrom } {
  if (offer?.cost) {
    return { percent: Math.round((offer.cost * 100) / offer.total), from: 'offer' }
  }
  return { percent: habits.costPercent, from: habits.costCases > 0 ? 'cases' : 'target' }
}

export function basisLines(habits: CaseHabits, sources: PlanSources): string[] {
  const { costCases, weekCases, installmentCases, paidCases } = habits
  const fromCases = (count: number) => `照你做完的 ${count} 案`
  const cost: Record<CostFrom, string> = {
    offer: '照這份報價填的',
    cases: fromCases(costCases),
    target: `用目標毛利 ${100 - habits.costPercent}% 推，舊案支出沒記齊`,
    typed: '你填的',
  }
  const weeks: Record<WeeksFrom, string> = { dates: '照這案的施工日期', cases: fromCases(weekCases), usual: `先抓 ${habits.weeks} 週，舊案還不夠`, typed: '你填的' }
  const split: Record<SplitFrom, string> = { offer: '照這份報價填的', cases: fromCases(installmentCases), usual: '常見的分法' }
  const figures = [
    { name: '成本', from: cost[sources.cost] },
    { name: '週數', from: weeks[sources.weeks] },
    { name: '分期', from: split[sources.split] },
    { name: '付款時間', from: paidCases > 0 ? fromCases(paidCases) : '先當每兩週付一次' },
  ]
  return [...new Set(figures.map(({ from }) => from))].map((from) => `${figures.filter((figure) => figure.from === from).map(({ name }) => name).join('、')}：${from}`)
}

export function planText({ total, startOn, weeks }: Pick<NextCase, 'total' | 'startOn' | 'weeks'>): string {
  return `${bareAmount(total)}，${monthDay(startOn)} 開工，做 ${weeks} 週`
}

export function assumptionText({ costPercent, installments }: Pick<NextCase, 'costPercent' | 'installments'>): string {
  return `成本占 ${costPercent}%，分 ${splitText(installments)}`
}

export function laterText(items: CashFlowItem[], until: string): string {
  const later = items.filter(({ on }) => on > until)
  const total = (direction: 'in' | 'out') => later.filter((item) => item.direction === direction).reduce((sum, { amount }) => sum + amount, 0)
  const parts = [total('in') > 0 && `還會收 ${bareAmount(total('in'))}`, total('out') > 0 && `還要付 ${bareAmount(total('out'))}`].filter(Boolean)
  return parts.length > 0 ? `${monthDay(until)} 以後${parts.join('、')}，圖上沒有。` : ''
}

type Forecast = { days: DayBalance[]; outlook: CashOutlook }

export type NextCaseAnswer = { short: boolean; verdict: string; low: string; compared: string }

export function nextCaseAnswer(before: Forecast, after: Forecast, known: boolean): NextCaseAnswer {
  const lowOf = ({ days, outlook }: Forecast) => days[outlook.lowest]
  const [was, now] = [lowOf(before), lowOf(after)]
  if (!known) {
    const needed = (balance: number, enough: string) => (balance < 0 ? `帳上要有 ${unbrokenMoney(-balance)}，${enough}` : `帳上就算是 0，${enough.replace('才', '也')}`)
    return { short: false, verdict: needed(now.balance, '再接這案才撐得住'), low: '', compared: `不接的話，${needed(was.balance, '才夠付')}。` }
  }
  const lowest = ({ on, balance }: DayBalance) => (balance < 0 ? `${monthDay(on)} 最多差 ${unbrokenMoney(-balance)}` : `最低 ${monthDay(on)} 剩 ${unbrokenMoney(balance)}`)
  const { firstShort } = after.outlook
  const compared = `不接的話，${lowest(was)}。`
  if (now.balance >= 0) {
    return { short: false, verdict: was.balance < 0 ? '接了反而撐得住，' : '再接這案撐得住，', low: lowest(now), compared }
  }
  const from = firstShort === null ? '' : `${firstShort === 0 ? '今天' : `${monthDay(after.days[firstShort].on)} `}起不夠；`
  const verdict = was.balance >= 0 ? '再接這案撐不住，' : now.balance < was.balance ? '本來就不夠，接了差更多，' : now.balance > was.balance ? '還是不夠，但差得比較少，' : '本來就不夠，接了也一樣，'
  return { short: true, verdict, low: lowest(now), compared: from + compared }
}
