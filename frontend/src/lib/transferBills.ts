import type { PaymentMilestone, ShareOtherDue, TransferReport } from '../api/types.ts'
import { unbrokenMoney } from './format.ts'
import { installmentLabel } from './installments.ts'
import { dueOnBill } from './paymentText.ts'

export const maxPendingReports = 3

export type TransferBill = { id: number; name: string; due: number }

export type TransferPart = TransferBill & { amount: number; left: number }

export function openTransferBills(payment: PaymentMilestone, otherDue: ShareOtherDue | undefined): TransferBill[] {
  const due = payment.requestedAt && (payment.transferReports ?? []).length < maxPendingReports ? dueOnBill(payment) : 0
  const others = (otherDue?.lines ?? []).flatMap(({ reportableId, name, amount }) => (reportableId ? [{ id: reportableId, name, due: amount }] : []))
  return due > 0 ? [{ id: payment.id, name: installmentLabel(payment), due }, ...others] : others
}

export function totalDue(bills: TransferBill[]): number {
  return bills.reduce((sum, bill) => sum + bill.due, 0)
}

export function splitTransfer(bills: TransferBill[], amount: number): TransferPart[] {
  let rest = amount
  return bills.map((bill) => {
    const part = Math.min(bill.due, rest)
    rest -= part
    return { ...bill, amount: part, left: bill.due - part }
  })
}

export function sharedTransferText(reports: TransferReport[] | undefined): string {
  const totals = (reports ?? []).flatMap(({ amount, batchTotal }) => (batchTotal && batchTotal > amount ? [batchTotal] : []))
  return totals.map((total) => `，和其他款項一次匯 ${unbrokenMoney(total)}`).join('')
}
