import { formatMoney } from './format.ts'
import { groupByTrade } from './items.ts'

export type BudgetState = 'within' | 'slightlyOver' | 'over'

export type BudgetGap = {
  budget: number
  total: number
  gap: number
  overPercent: number
  state: BudgetState
}

export type TradeShare = { trade: string; amount: number; percent: number }

export const slightlyOverPercent = 10

export function budgetGap(budget: number | undefined, total: number): BudgetGap | null {
  if (!budget || budget <= 0) {
    return null
  }
  const gap = total - budget
  const overPercent = gap > 0 ? Math.round((gap * 1000) / budget) / 10 : 0
  const state: BudgetState = gap <= 0 ? 'within' : gap * 100 <= budget * slightlyOverPercent ? 'slightlyOver' : 'over'
  return { budget, total, gap, overPercent, state }
}

export function topTrades(items: { trade: string; amount: number }[], limit = 3): TradeShare[] {
  const groups = groupByTrade(items).filter((group) => group.subtotal > 0)
  const subtotal = groups.reduce((sum, group) => sum + group.subtotal, 0)
  return groups
    .sort((a, b) => b.subtotal - a.subtotal)
    .slice(0, limit)
    .map((group) => ({ trade: group.trade, amount: group.subtotal, percent: Math.round((group.subtotal * 100) / subtotal) }))
}

export function signedAmount(amount: number): string {
  return amount < 0 ? `−${formatMoney(-amount)}` : `+${formatMoney(amount)}`
}

export function pendingChangesText(count: number, total: number): string {
  if (count <= 0) {
    return ''
  }
  return `另有 ${count} 張待簽變更單 ${signedAmount(total)}`
}

export function afterSignGap(budget: number | undefined, contractTotal: number, changeTotal: number): BudgetGap | null {
  if (contractTotal <= 0) {
    return null
  }
  return budgetGap(budget, contractTotal + changeTotal)
}

export function afterSignText(gap: BudgetGap): string {
  if (gap.gap > 0) {
    return `簽了之後：超出預算 ${formatMoney(gap.gap)}（${gap.overPercent}%）`
  }
  if (gap.gap === 0) {
    return '簽了之後：剛好用完預算'
  }
  return `簽了之後：仍在預算內，還剩 ${formatMoney(-gap.gap)}`
}
