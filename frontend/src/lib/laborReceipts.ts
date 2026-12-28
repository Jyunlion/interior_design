import type { LaborReceiptChoice, LaborReceiptMark, Payable } from '../api/types.ts'

export const maxWork = 120
export const maxReceiptName = 40
export const askBookkeeperFrom = 20000

export const newLaborReceiptPath = (expenseId: number) => `/money/labor-receipts/new?expense=${expenseId}`
export const laborReceiptPath = (receiptId: number) => `/money/labor-receipts/${receiptId}`

export function mayNeedWithholding(items: Pick<Payable, 'amount' | 'mayWithhold'>[]): boolean {
  return items.reduce((sum, { amount, mayWithhold }) => sum + (mayWithhold ? amount : 0), 0) >= askBookkeeperFrom
}

type Paid = { expenseId: number; paidOn: string; amount: number; laborReceipt?: LaborReceiptMark }

export type MadeReceipt = { id: number; returned: boolean; paidOn: string; total: number; count: number }
export type PaymentWithoutReceipt = { expenseId: number; paidOn: string; total: number; count: number }

export function laborReceiptsOf(paid: Paid[]): { made: MadeReceipt[]; missing: PaymentWithoutReceipt[] } {
  const made = new Map<number, MadeReceipt>()
  const missing = new Map<string, PaymentWithoutReceipt>()
  for (const { expenseId, paidOn, amount, laborReceipt } of paid) {
    if (!laborReceipt) {
      continue
    }
    const group = laborReceipt.id
      ? (made.get(laborReceipt.id) ?? { ...laborReceipt, paidOn, total: 0, count: 0 })
      : (missing.get(paidOn) ?? { expenseId, paidOn, total: 0, count: 0 })
    group.total += amount
    group.count += 1
    if ('id' in group) {
      made.set(group.id, group)
    } else {
      missing.set(paidOn, group)
    }
  }
  return { made: [...made.values()], missing: [...missing.values()] }
}

export function workText({ caseName, trade, note }: Pick<LaborReceiptChoice, 'caseName' | 'trade' | 'note'>): string {
  return [...[caseName, trade, note.trim().replace(/\s+/g, ' ')].filter(Boolean).join('・')].slice(0, maxWork).join('')
}

export function netPaid(total: number, withholding: number | null, supplement: number | null): number | null {
  return withholding === null || supplement === null ? null : total - withholding - supplement
}
