import type { ProfitDrop } from '../api/types.ts'
import { formatMoney } from './format.ts'

export type Margin = { amount: number; percent: number | null }

export function grossMargin(contractTotal: number, expenseTotal: number): Margin {
  const amount = contractTotal - expenseTotal
  const percent = contractTotal > 0 ? Math.round((amount / contractTotal) * 1000) / 10 : null
  return { amount, percent }
}

export function profitDropText({ level, profit, revenue, targetPercent, atMost }: ProfitDrop): string {
  return level === 'loss' ? `照現在的成本${atMost ? '至少' : ''}會虧 ${formatMoney(-profit)}` : `預估毛利${atMost ? '最多' : ''}剩 ${grossMargin(revenue, revenue - profit).percent}%，低於目標 ${targetPercent}%`
}
