import { describe, expect, it } from 'vitest'
import type { Expense } from '../api/types.ts'
import { everyExpense, expenseChoices, expenseGroups, filterExpenses, isFiltered, noTrade, tradeOf } from './expenseList.ts'

const expense = (id: number, spentOn: string, extra: Partial<Expense> = {}): Expense => ({
  id, caseId: 1, spentOn, payee: '阿明', trade: '水電', amount: 1000, note: '', paid: true, paidOn: spentOn, photoIds: [], reimbursable: false, expectedPayOn: '', invoiceNo: '', advanceId: null, createdAt: '', ...extra,
})

const list = [
  expense(1, '2026-10-02'),
  expense(2, '2026-12-03', { paid: false }),
  expense(3, '2026-12-01', { trade: ' ', payee: '冠軍建材', amount: 5000 }),
  expense(4, '2026-11-01', { paid: false, expectedPayOn: '2026-12-10' }),
  expense(5, '2026-12-09'),
]

describe('the expense list', () => {
  it('puts unpaid ones first by expected day, then paid ones by month from the latest', () => {
    expect(expenseGroups(list).map(({ title, expenses, total }) => [title, expenses.map(({ id }) => id), total])).toEqual([
      ['還沒付', [4, 2], 2000],
      ['2026 年 12 月', [5, 3], 6000],
      ['2026 年 10 月', [1], 1000],
    ])
  })

  it('filters by any mix of unpaid, trade and payee', () => {
    const ids = (filter: Partial<typeof everyExpense>) => filterExpenses(list, { ...everyExpense, ...filter }).map(({ id }) => id)
    expect(ids({})).toEqual([1, 2, 3, 4, 5])
    expect(ids({ unpaid: true })).toEqual([2, 4])
    expect(ids({ trade: noTrade })).toEqual([3])
    expect(ids({ trade: '水電', payee: '冠軍建材' })).toEqual([])
    expect(isFiltered(everyExpense)).toBe(false)
    expect(isFiltered({ ...everyExpense, unpaid: true })).toBe(true)
  })

  it('offers each trade with its count and total, largest first', () => {
    expect(expenseChoices(list, tradeOf).map(({ value, label }) => [value, label.replaceAll('\u00a0', ' ')])).toEqual([
      [noTrade, '沒寫工種　1 筆 NT$ 5,000'],
      ['水電', '水電　4 筆 NT$ 4,000'],
    ])
  })
})
