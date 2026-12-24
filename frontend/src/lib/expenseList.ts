import type { Expense } from '../api/types.ts'
import { formatMoney } from './format.ts'
import { monthTitle } from './siteDiary.ts'

export type ExpenseFilter = { unpaid: boolean; trade: string; payee: string }

export const everyExpense: ExpenseFilter = { unpaid: false, trade: '', payee: '' }

export function isFiltered({ unpaid, trade, payee }: ExpenseFilter): boolean {
  return unpaid || trade !== '' || payee !== ''
}

export const noTrade = '沒寫工種'

export function tradeOf({ trade }: Pick<Expense, 'trade'>): string {
  return trade.trim() || noTrade
}

export function filterExpenses(expenses: Expense[], { unpaid, trade, payee }: ExpenseFilter): Expense[] {
  return expenses.filter((expense) => (!unpaid || !expense.paid) && (!trade || tradeOf(expense) === trade) && (!payee || expense.payee === payee))
}

export function sumExpenses(expenses: Pick<Expense, 'amount'>[]): number {
  return expenses.reduce((sum, { amount }) => sum + amount, 0)
}

export type ExpenseChoice = { value: string; label: string }

export function expenseChoices(expenses: Expense[], keyOf: (expense: Expense) => string): ExpenseChoice[] {
  const groups = new Map<string, Expense[]>()
  for (const expense of expenses) {
    groups.set(keyOf(expense), [...(groups.get(keyOf(expense)) ?? []), expense])
  }
  return [...groups]
    .map(([value, own]) => ({ value, count: own.length, total: sumExpenses(own) }))
    .sort((a, b) => b.total - a.total || a.value.localeCompare(b.value))
    .map(({ value, count, total }) => ({ value, label: `${value}　${count} 筆 ${formatMoney(total)}` }))
}

export type ExpenseGroup = { key: string; title: string; expenses: Expense[]; total: number }

export const unpaidGroupKey = 'unpaid'

export function expenseGroups(expenses: Expense[]): ExpenseGroup[] {
  const due = ({ expectedPayOn }: Expense) => expectedPayOn || '9999'
  const unpaid = expenses.filter(({ paid }) => !paid).sort((a, b) => due(a).localeCompare(due(b)))
  const months = new Map<string, Expense[]>()
  for (const expense of expenses.filter(({ paid }) => paid).sort((a, b) => b.spentOn.localeCompare(a.spentOn))) {
    const key = expense.spentOn.slice(0, 7)
    months.set(key, [...(months.get(key) ?? []), expense])
  }
  const group = (key: string, title: string, own: Expense[]): ExpenseGroup => ({ key, title, expenses: own, total: sumExpenses(own) })
  return [...(unpaid.length > 0 ? [group(unpaidGroupKey, '還沒付', unpaid)] : []), ...[...months].map(([key, own]) => group(key, monthTitle(key), own))]
}
