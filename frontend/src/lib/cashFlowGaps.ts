import type { CashFlow, MissingCost, NotIncludedAmount, NotIncludedReason, UndatedOutgoing, UndatedReason } from '../api/types.ts'
import { itemLink, itemTitle } from './cashFlow.ts'
import { tradeName } from './caseProfit.ts'
import { formatNearDate, unbrokenMoney } from './format.ts'
import { materialOrdersAnchor } from './materialOrders.ts'

export type CaseGap = { caseId: number; caseName: string; lines: string[]; amount: number; to: string }

export const undatedLabels: Record<UndatedReason, string> = {
  not_scheduled: '還沒排進場',
  visits_over: '進場日過了，報價成本還有剩',
  no_arrival_day: '訂料沒填到貨日',
}

function byCase<T extends { caseId: number }>(entries: T[]): T[][] {
  const groups = new Map<number, T[]>()
  for (const entry of entries) {
    groups.set(entry.caseId, [...(groups.get(entry.caseId) ?? []), entry])
  }
  return [...groups.values()]
}

export function undatedByCase(undated: UndatedOutgoing[]): CaseGap[] {
  return byCase(undated).map((entries) => {
    const { caseId, caseName } = entries[0]
    const reasons = (Object.keys(undatedLabels) as UndatedReason[]).filter((reason) => entries.some((e) => e.reason === reason))
    const lines = reasons.map((reason) => {
      const trades = entries.filter((e) => e.reason === reason).map((e) => `${tradeName(e.trade)} ${unbrokenMoney(e.amount)}`)
      return `${undatedLabels[reason]}：${trades.join('、')}`
    })
    const onlyOrders = reasons.every((reason) => reason === 'no_arrival_day')
    return {
      caseId,
      caseName,
      lines,
      amount: undatedTotal(entries),
      to: onlyOrders ? `/cases/${caseId}?tab=selections#${materialOrdersAnchor}` : `/cases/${caseId}?tab=schedule`,
    }
  })
}

export function undatedTotal(undated: UndatedOutgoing[]): number {
  return undated.reduce((sum, { amount }) => sum + amount, 0)
}

export function missingByCase(missing: MissingCost[]): CaseGap[] {
  return byCase(missing).map((entries) => {
    const { caseId, caseName } = entries[0]
    const names = (materialsOnly: boolean) =>
      entries
        .filter((e) => e.materialsOnly === materialsOnly)
        .map((e) => tradeName(e.trade))
        .join('、')
    const lines = [
      ['沒填成本或工錢', names(false)],
      ['缺材料費', names(true)],
    ].flatMap(([label, trades]) => (trades ? [`${label}：${trades}`] : []))
    return { caseId, caseName, lines, amount: 0, to: `/cases/${caseId}?tab=expenses` }
  })
}

export type LeftOutRow = { left: NotIncludedAmount; title: string; note: string; amount: number; to: string }

const incomeOrder: NotIncludedReason[] = ['no_date', 'no_warranty_months', 'not_billed', 'not_accepted', 'after_window', 'archived']

function leftOutNote({ reason, on = '', direction, kind }: NotIncludedAmount): string {
  switch (reason) {
    case 'after_window':
      return `預計 ${formatNearDate(on)} ${direction === 'in' ? '收' : '付'}`
    case 'no_date':
      return kind === 'deposit' ? '沒填預計退還日' : '推不出日期，還沒設請款時機或開工與完工日'
    case 'not_billed':
      return kind === 'advance' ? '還沒請款' : '還沒請款，推不出日期'
    case 'not_accepted':
      return '驗收後才開始算保固'
    case 'no_warranty_months':
      return '還沒設保固幾個月'
    default:
      return '案件已封存'
  }
}

export function leftOutRows(left: NotIncludedAmount[]): LeftOutRow[] {
  return [...left].sort((a, b) => incomeOrder.indexOf(a.reason) - incomeOrder.indexOf(b.reason)).map((item) => ({ left: item, title: itemTitle(item), note: leftOutNote(item), amount: item.amount, to: itemLink(item) }))
}

export type LeftOut = { income: NotIncludedAmount[]; archived: NotIncludedAmount[]; laterSpending: NotIncludedAmount[] }

export function leftOutOf(notIncluded: NotIncludedAmount[]): LeftOut {
  const incoming = notIncluded.filter(({ direction }) => direction === 'in')
  return {
    income: incoming.filter(({ reason }) => reason !== 'archived'),
    archived: incoming.filter(({ reason }) => reason === 'archived'),
    laterSpending: notIncluded.filter(({ direction }) => direction === 'out'),
  }
}

export function gapsText({ notIncluded, undatedOut, missingCosts }: Pick<CashFlow, 'notIncluded' | 'undatedOut' | 'missingCosts'>): string {
  const what = [
    leftOutOf(notIncluded).income.some(({ reason }) => reason !== 'after_window') && '款項',
    undatedOut.length + missingCosts.length > 0 && '支出',
  ].filter(Boolean)
  return what.length > 0 ? `還有${what.join('和')}沒算進來` : ''
}
