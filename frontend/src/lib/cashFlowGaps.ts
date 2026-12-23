import type { MissingCost, UndatedOutgoing, UndatedReason } from '../api/types.ts'
import { tradeName } from './caseProfit.ts'
import { unbrokenMoney } from './format.ts'
import { materialOrdersAnchor } from './materialOrders.ts'

export type CaseGap = { caseId: number; caseName: string; lines: string[]; amount: number; to: string }

const undatedLabels: Record<UndatedReason, string> = {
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
