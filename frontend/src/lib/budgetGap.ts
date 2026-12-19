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
