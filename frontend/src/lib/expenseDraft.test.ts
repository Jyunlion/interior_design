import { describe, expect, it } from 'vitest'
import { emptyExpense, expenseMoreMatters, expenseMoreSummary } from './expenseDraft.ts'

const today = '2026-12-30'
const plain = { ...emptyExpense(), spentOn: today, paidOn: today }

describe('expenseMoreSummary', () => {
  it('says what the folded fields are set to, the ones about money first', () => {
    expect(expenseMoreSummary(plain, today)).toBe('今天・已付')
    expect(expenseMoreSummary({ ...plain, spentOn: '2026-12-01', paidOn: '2026-12-04', trade: '水電', note: ' 配管 ' }, today)).toBe('12/1・12/4付・水電・配管')
    expect(expenseMoreSummary({ ...plain, reimbursable: true, paid: false, paidOn: '', invoiceNo: 'AB-12345678' }, today)).toBe('代墊・今天・還沒付・AB-12345678')
    expect(expenseMoreSummary({ ...plain, spentOn: '', paid: false, paidOn: '', expectedPayOn: '2027-01-05' }, today)).toBe('還沒付，2027/1/5付')
  })
})

describe('expenseMoreMatters', () => {
  it('is about notes, invoices, advances and unpaid ones, not the date or the trade', () => {
    expect(expenseMoreMatters({ ...plain, trade: '水電', spentOn: '2026-12-01' })).toBe(false)
    for (const change of [{ note: '配管' }, { invoiceNo: 'AB-12345678' }, { reimbursable: true }, { paid: false }]) {
      expect(expenseMoreMatters({ ...plain, ...change })).toBe(true)
    }
  })
})
