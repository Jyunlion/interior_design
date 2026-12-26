import type { Payable, Payout, PayoutBoard, PayoutPayee } from '../api/types.ts'

export function payableOf(expenseId: number, payee: string, amount: number, dueOn?: string, more: Partial<Payable> = {}): Payable {
  return { expenseId, caseId: 1, caseName: '王宅', payee, trade: '水電', amount, spentOn: '2026-12-20', paidOn: '', note: '', dueOn, ...more }
}

export function payeeOf(name: string, items: Payable[], more: Partial<PayoutPayee> = {}): PayoutPayee {
  return { key: name, name, contactId: 1, bankAccount: null, items, ...more }
}

export function payoutOf(id: number, name: string, items: Payable[], more: Partial<Payout> = {}): Payout {
  return { id, name, contactId: id, bankAccount: null, items, total: items.reduce((sum, { amount }) => sum + amount, 0), paidOn: '', paidAt: null, toldAt: null, ...more }
}

export function boardOf(more: Partial<PayoutBoard> = {}): PayoutBoard {
  return { today: '2026-12-25', weekEnd: '2026-12-27', payees: [], payouts: [], pendingClaims: [], cashNow: null, ...more }
}
