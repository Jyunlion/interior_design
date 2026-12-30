import type { MonthMoney } from '../api/types.ts'
import { monthName } from './dateText.ts'
import { formatMoney } from './format.ts'

export function monthResultText({ month, received, spent }: MonthMoney): string {
  return `${monthName(month)}：已收 ${formatMoney(received)}，支出 ${formatMoney(spent)}`
}

export function trendPeak(months: MonthMoney[]): number {
  return Math.max(0, ...months.flatMap(({ received, spent }) => [received, spent]))
}

export function barPercent(amount: number, peak: number): number {
  return amount <= 0 || peak <= 0 ? 0 : Math.max(2, Math.round((amount / peak) * 100))
}
