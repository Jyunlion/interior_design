import type { Case, ClientRefund, Settlement, SettlementPaid, SettlementRecord } from '../api/types.ts'
import { monthDay } from './dateText.ts'
import { formatMoney } from './format.ts'
import { toCaseClient } from './myWords.ts'
import { refundMethodLabel } from './refundText.ts'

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

type Settled = Pick<Settlement, 'balance' | 'retention' | 'retentionHeld' | 'dueNow'>

export function afterRefunds<T extends Settled>(settlement: T, refunded: number): T {
  if (refunded === 0) {
    return settlement
  }
  const balance = settlement.balance + refunded
  const retentionHeld = Math.min(settlement.retention.reduce((sum, { amount }) => sum + amount, 0), Math.max(balance, 0))
  return { ...settlement, balance, retentionHeld, dueNow: balance - retentionHeld }
}

function dueText(before: number, after: number): string {
  if (after < 0) {
    return `溢收 ${formatMoney(-after)}`
  }
  return before < 0 && after === 0 ? '溢收已全數退還' : `本次尾款 ${formatMoney(after)}`
}

export function settlementMessage(caseData: Pick<Case, 'name' | 'clientName'>, settlement: Settlement, reported = 0, refunds: Pick<ClientRefund, 'amount'>[] = []): string {
  const refunded = refundedTotal(refunds)
  const { dueNow, retentionHeld } = afterRefunds(settlement, refunded)
  const returned = refunded > 0 ? `，已退還 ${formatMoney(refunded)}` : ''
  const waiting = reported > 0 ? `；您回報的匯款 ${formatMoney(reported)} 確認入帳後會再扣掉` : ''
  const due = dueText(settlement.dueNow, dueNow)
  const retention = retentionHeld > 0 ? `（保留款 ${formatMoney(retentionHeld)} 日後再收）` : ''
  const advance = (settlement.advanceBalance ?? 0) > 0 ? `；另有代墊款 ${formatMoney(settlement.advanceBalance ?? 0)} 待收` : ''
  return toCaseClient(caseData, `「${caseData.name}」完工結算：工程總價 ${formatMoney(settlement.contractTotal)}，已收 ${formatMoney(settlement.paidTotal)}${returned}，${due}${retention}${advance}${waiting}。明細請看連結，核對無誤後麻煩在頁面上簽名確認：`)
}

export function settlementPaidMessage(caseData: Pick<Case, 'name' | 'clientName'>, paid: SettlementPaid): string {
  const left = paid.due > 0 ? `尾款還剩 ${formatMoney(paid.due)}` : '尾款已付清，謝謝您'
  return toCaseClient(caseData, `「${caseData.name}」已收到 ${formatMoney(paid.total)}，${left}。付款紀錄和您簽名的結算單都在這裡：`)
}

export function settlementConfirmHint(settlement: Settled, refunds: Pick<ClientRefund, 'amount'>[]): string {
  const after = '之後若有變動，設計師會另開新版結算單請您確認。'
  if (settlement.dueNow >= 0 || afterRefunds(settlement, refundedTotal(refunds)).dueNow > 0) {
    return `確認後代表您同意以上結算金額，尾款依此支付；${after}`
  }
  const how = refunds.length > 0 ? '溢收款依上方退款紀錄退還' : '設計師會與您確認退還方式'
  return `確認後代表您同意以上結算金額，${how}；${after}`
}

export function refundedTotal(refunds: Pick<ClientRefund, 'amount'>[]): number {
  return refunds.reduce((sum, refund) => sum + refund.amount, 0)
}

export function amountDue(settlement: Settled, refunds: Pick<ClientRefund, 'amount'>[]): { label: string; amount: number } {
  const after = afterRefunds(settlement, refundedTotal(refunds)).dueNow
  if (after < 0) {
    return { label: refunds.length > 0 ? '尚未退還' : '溢收金額', amount: -after }
  }
  if (refunds.length === 0) {
    return { label: '本次應付尾款', amount: after }
  }
  return { label: after === 0 && settlement.dueNow < 0 ? '溢收已全數退還' : '退款後應付', amount: after }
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
  return toCaseClient(caseData, `「${caseData.name}」多收的工程款 ${formatMoney(refund.amount)} 已於 ${monthDay(refund.refundedOn)} ${how}退還給您，麻煩查收。${rest}${link}`)
}
