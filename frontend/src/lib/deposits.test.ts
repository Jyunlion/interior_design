import { describe, expect, it } from 'vitest'
import type { Deposit } from '../api/types.ts'
import { depositExpenseDraft, depositTotals, depositWithheld } from './deposits.ts'

const base: Deposit = { id: 1, caseId: 1, payee: '管委會', amount: 30000, paidOn: '2026-11-01', expectedRefundOn: '', note: '', refundedOn: '', refundedAmount: 0, overdue: false, expenseId: null, createdAt: '' }

describe('depositTotals', () => {
  it('sums outstanding deposits and what was withheld on refund', () => {
    const totals = depositTotals([
      base,
      { ...base, id: 2, amount: 10000, expectedRefundOn: '2026-11-30', overdue: true },
      { ...base, id: 3, amount: 5000, refundedOn: '2026-12-01', refundedAmount: 4200 },
    ])
    expect(totals).toEqual({ outstanding: 40000, outstandingCount: 2, overdueCount: 1, missingRefundDateCount: 1, withheld: 800 })
  })

  it('reports no deduction for deposits not yet refunded', () => {
    expect(depositWithheld(base)).toBe(0)
    expect(depositWithheld({ ...base, refundedOn: '2026-12-01', refundedAmount: 30000 })).toBe(0)
    expect(depositWithheld({ ...base, refundedOn: '2026-12-01', refundedAmount: 0 })).toBe(30000)
  })

  it('drafts the deduction as an expense dated on the refund day', () => {
    expect(depositExpenseDraft({ ...base, refundedOn: '2026-12-01', refundedAmount: 28000 })).toEqual({
      spentOn: '2026-12-01',
      payee: '管委會',
      trade: '其他',
      amount: 2000,
      note: '押金被扣',
      paid: true,
      paidOn: '2026-12-01',
      photoIds: [],
      reimbursable: false,
      expectedPayOn: '',
      invoiceNo: '',
    })
  })
})
