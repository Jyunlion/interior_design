import type { Expense } from '../api/types.ts'

export type PayeeTotal = { payee: string; total: number; count: number }

export function totalsByPayee(expenses: Expense[]): PayeeTotal[] {
  const totals = new Map<string, PayeeTotal>()
  for (const expense of expenses) {
    const current = totals.get(expense.payee) ?? { payee: expense.payee, total: 0, count: 0 }
    totals.set(expense.payee, { ...current, total: current.total + expense.amount, count: current.count + 1 })
  }
  return [...totals.values()].sort((a, b) => b.total - a.total || a.payee.localeCompare(b.payee))
}

export type Margin = { amount: number; percent: number | null }

export function grossMargin(contractTotal: number, expenseTotal: number): Margin {
  const amount = contractTotal - expenseTotal
  const percent = contractTotal > 0 ? Math.round((amount / contractTotal) * 1000) / 10 : null
  return { amount, percent }
}
