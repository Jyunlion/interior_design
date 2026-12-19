import type { Deposit, ExpenseInput } from '../api/types.ts'
import { otherTradeLabel } from './phrases.ts'

export const depositPayees = ['管委會', '房東'] as const

export type DepositTotals = { outstanding: number; outstandingCount: number; overdueCount: number; missingRefundDateCount: number; withheld: number }

export function depositTotals(deposits: Deposit[]): DepositTotals {
  const totals: DepositTotals = { outstanding: 0, outstandingCount: 0, overdueCount: 0, missingRefundDateCount: 0, withheld: 0 }
  for (const d of deposits) {
    if (d.refundedOn) {
      totals.withheld += d.amount - d.refundedAmount
      continue
    }
    totals.outstanding += d.amount
    totals.outstandingCount += 1
    if (d.overdue) {
      totals.overdueCount += 1
    }
    if (!d.expectedRefundOn) {
      totals.missingRefundDateCount += 1
    }
  }
  return totals
}

export function depositWithheld(d: Pick<Deposit, 'amount' | 'refundedOn' | 'refundedAmount'>): number {
  return d.refundedOn ? d.amount - d.refundedAmount : 0
}

export function depositExpenseDraft(d: Deposit): ExpenseInput {
  return {
    spentOn: d.refundedOn,
    payee: d.payee,
    trade: otherTradeLabel,
    amount: depositWithheld(d),
    note: d.note ? `押金被扣（${d.note}）` : '押金被扣',
    paid: true,
    paidOn: d.refundedOn,
    photoIds: [],
    reimbursable: false,
    expectedPayOn: '',
    invoiceNo: '',
  }
}
