import type { Case, CaseSummary, ClientRefund, ClientRefundMethod, Settlement, SettlementRecord } from '../api/types.ts'
import { clientGreeting } from './clientMessages.ts'
import { formatMoney } from './format.ts'

export type SettlementState = 'none' | 'waiting' | 'confirmed' | 'outdated' | 'reconfirm'

export function settlementState(latest: SettlementRecord | null): SettlementState {
  if (!latest) {
    return 'none'
  }
  if (latest.confirmedAt) {
    return latest.changed ? 'reconfirm' : 'confirmed'
  }
  return latest.changed ? 'outdated' : 'waiting'
}

export function issueLabel(latest: SettlementRecord | null): string {
  const state = settlementState(latest)
  if (state === 'reconfirm' && latest) {
    return `產生第 ${latest.version + 1} 版結算單`
  }
  if (state === 'outdated') {
    return '更新結算單'
  }
  return '產生結算單連結'
}

export function settlementMessage(caseData: Pick<Case, 'name' | 'clientName'>, settlement: Settlement): string {
  const greeting = clientGreeting(caseData)
  const due = settlement.dueNow >= 0 ? `本次尾款 ${formatMoney(settlement.dueNow)}` : `溢收 ${formatMoney(-settlement.dueNow)}`
  const retention = settlement.retentionHeld > 0 ? `（保留款 ${formatMoney(settlement.retentionHeld)} 日後再收）` : ''
  const advance = (settlement.advanceBalance ?? 0) > 0 ? `；另有代墊款 ${formatMoney(settlement.advanceBalance ?? 0)} 待收` : ''
  return `${greeting}，「${caseData.name}」完工結算：工程總價 ${formatMoney(settlement.contractTotal)}，已收 ${formatMoney(settlement.paidTotal)}，${due}${retention}${advance}。明細請看連結，核對無誤後麻煩在頁面上簽名確認：`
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

export function settlementConfirmHint(settlement: Pick<Settlement, 'dueNow'>, refunds: Pick<ClientRefund, 'amount'>[]): string {
  const after = '之後若有變動，設計師會另開新版結算單請您確認。'
  if (settlement.dueNow >= 0) {
    return `確認後代表您同意以上結算金額，尾款依此支付；${after}`
  }
  const how = refunds.length > 0 ? '溢收款依上方退款紀錄退還' : '設計師會與您確認退還方式'
  return `確認後代表您同意以上結算金額，${how}；${after}`
}

export function refundedTotal(refunds: Pick<ClientRefund, 'amount'>[]): number {
  return refunds.reduce((sum, refund) => sum + refund.amount, 0)
}

function monthDay(date: string): string {
  return `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`
}

export function refundMessage(
  caseData: Pick<Case, 'name' | 'clientName'>,
  refund: Pick<ClientRefund, 'refundedOn' | 'amount' | 'method' | 'accountLast5'>,
  stillOverpaid: number,
  withLink: boolean,
): string {
  const account = refund.method === 'transfer' && refund.accountLast5 ? `至您末五碼 ${refund.accountLast5} 的帳戶` : ''
  const how = refund.method === 'other' ? '' : `以${refundMethodLabel(refund.method)}${account}`
  const rest = stillOverpaid > 0 ? `其餘 ${formatMoney(stillOverpaid)} 會再退還給您。` : '多收的款項已全部退還。'
  const link = withLink ? '退款紀錄可在結算單查看：' : ''
  return `${clientGreeting(caseData)}，「${caseData.name}」多收的工程款 ${formatMoney(refund.amount)} 已於 ${monthDay(refund.refundedOn)} ${how}退還給您，麻煩查收。${rest}${link}`
}

export const clientRefundsAnchor = 'client-refunds'

export function clientRefundsPath(caseId: number): string {
  return `/cases/${caseId}/settlement#${clientRefundsAnchor}`
}

export function netReceived(summary: Pick<CaseSummary, 'paidTotal' | 'refundedTotal'>): number {
  return summary.paidTotal - (summary.refundedTotal ?? 0)
}

export function refundedNote(refunded: number): string {
  return `已收已扣掉退給業主的 ${formatMoney(refunded)}`
}

export function overpaymentLabel(amount: number): string {
  return `溢收 ${formatMoney(amount)} 待退`
}
