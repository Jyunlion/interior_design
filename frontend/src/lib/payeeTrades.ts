import type { PayeeAnnualRow } from '../api/types.ts'

const shownWhole = 3
const shownFirst = 2

export function tradesByPaid({ trades, expenses }: Pick<PayeeAnnualRow, 'trades' | 'expenses'>): string[] {
  const paidFor = (trade: string) => expenses.reduce((sum, expense) => (expense.trade === trade ? sum + expense.amount : sum), 0)
  return trades.map((trade) => ({ trade, paid: paidFor(trade) })).sort((a, b) => b.paid - a.paid).map(({ trade }) => trade)
}

export function tradesInShort(trades: string[]): string {
  return trades.length > shownWhole ? `${trades.slice(0, shownFirst).join('、')} 等\u00a0${trades.length}\u00a0種` : trades.join('、')
}
