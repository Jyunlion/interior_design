import type { CaseSummary, ClientRefund, ClientRefundMethod } from '../api/types.ts'
import { formatMoney } from './format.ts'

export function netReceived(summary: Pick<CaseSummary, 'paidTotal' | 'refundedTotal'>): number {
  return summary.paidTotal - (summary.refundedTotal ?? 0)
}

export function refundedNote(refunded: number): string {
  return `已收已扣掉退給業主的 ${formatMoney(refunded)}`
}

export function overpaymentLabel(amount: number): string {
  return `溢收 ${formatMoney(amount)} 待退`
}

export const refundMethods: { value: ClientRefundMethod; label: string }[] = [
  { value: 'transfer', label: '轉帳' },
  { value: 'cash', label: '現金' },
  { value: 'other', label: '其他' },
]

export function refundMethodLabel(method: ClientRefundMethod): string {
  return refundMethods.find((option) => option.value === method)?.label ?? '其他'
}

export function refundHowText(refund: Pick<ClientRefund, 'method' | 'accountLast5'>): string {
  if (refund.method === 'transfer' && refund.accountLast5) {
    return `轉帳退還至末五碼 ${refund.accountLast5}`
  }
  return `${refundMethodLabel(refund.method)}退還`
}
