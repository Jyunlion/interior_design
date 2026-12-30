import type { DismissedTransferReport, MilestonePayment, PaymentAdjustment, PaymentMethod, PaymentMilestone, ShareMoneyChange } from '../api/types.ts'
import { monthDay, taipeiDay, formatDay } from './dateText.ts'
import { formatMoney } from './format.ts'
import type { Balance } from './payments.ts'

export function paymentDueText(milestone: Pick<PaymentMilestone, 'status' | 'dueOn'>, action = '我已匯款'): string {
  if (!milestone.dueOn || milestone.status === 'paid' || milestone.status === 'pending') {
    return ''
  }
  return milestone.status === 'overdue'
    ? `付款期限為 ${formatDay(milestone.dueOn)}，若已匯款請按「${action}」告訴設計師，謝謝您`
    : `請於 ${formatDay(milestone.dueOn)}前付款`
}

export function paymentShortfall(milestone: Balance): number {
  return milestone.status === 'paid' ? 0 : Math.max(milestone.amount - milestone.paidAmount, 0)
}

export function latestPayment(milestone: Pick<PaymentMilestone, 'payments'>): MilestonePayment | undefined {
  const payments = milestone.payments ?? []
  return payments[payments.length - 1]
}

export function reportedTransferTotal(milestone: Pick<PaymentMilestone, 'transferReports'>): number {
  return (milestone.transferReports ?? []).reduce((sum, report) => sum + report.amount, 0)
}

export function dueOnBill(milestone: Balance & Pick<PaymentMilestone, 'transferReports'>): number {
  return Math.max(paymentShortfall(milestone) - reportedTransferTotal(milestone), 0)
}

export const transferReportedLabel = '已回報匯款・等待設計師確認'

export function transferPendingText(amount: number | undefined): string {
  return amount ? `已回報匯款 ${formatMoney(amount)}，等待設計師確認` : '已回報匯款，等待設計師確認'
}

export function remainingDueText(milestone: Pick<PaymentMilestone, 'status' | 'dueOn'>, remaining: number): string {
  if (remaining <= 0) {
    return ''
  }
  const still = `本期尚差 ${formatMoney(remaining)}`
  if (!milestone.dueOn) {
    return still
  }
  return milestone.status === 'overdue'
    ? `${still}，付款期限為 ${formatDay(milestone.dueOn)}，方便時再麻煩安排，謝謝您`
    : `${still}，請於 ${formatDay(milestone.dueOn)}前付款`
}

export function suggestedTransferAmount(milestone: Pick<PaymentMilestone, 'amount' | 'paidAmount' | 'status' | 'transferReports'>): number {
  return dueOnBill(milestone) || paymentShortfall(milestone)
}

export const paymentMethods: { value: Exclude<PaymentMethod, ''>; label: string }[] = [
  { value: 'transfer', label: '匯款' },
  { value: 'cash', label: '現金' },
  { value: 'check', label: '支票' },
  { value: 'other', label: '其他' },
]

export function paymentMethodText(payment: { method?: PaymentMethod; accountLast5?: string }): string {
  const label = paymentMethods.find((method) => method.value === payment.method)?.label ?? ''
  if (label === '' || !payment.accountLast5) {
    return label
  }
  return `${label}（末五碼 ${payment.accountLast5}）`
}

export function dismissedReportNotice(report: DismissedTransferReport): string {
  const reason = report.reason ? `：${report.reason}` : ''
  return `設計師尚未確認您 ${monthDay(taipeiDay(report.reportedAt))} 回報的 ${formatMoney(report.amount)}${reason}。如已匯款，請按「重新回報」並附上轉帳截圖`
}

export function dismissedReportBrief(report: DismissedTransferReport): string {
  const reason = report.reason ? `：${report.reason}` : ''
  return `設計師尚未確認您 ${monthDay(taipeiDay(report.reportedAt))} 回報的 ${formatMoney(report.amount)}${reason}`
}

const maxListedChanges = 3

function changeDirection(amount: number): string {
  return `${amount > 0 ? '加' : '減'} ${formatMoney(Math.abs(amount))}`
}

export function changeOrderNotes(changes: ShareMoneyChange[] | undefined): string[] {
  if (!changes || changes.length === 0) {
    return []
  }
  if (changes.length <= maxListedChanges) {
    return changes.map((change) => `含變更單 #${change.number} ${changeDirection(change.amount)}`)
  }
  const total = changes.reduce((sum, change) => sum + change.amount, 0)
  const numbers = changes.map((change) => `#${change.number}`).join('、')
  return [total === 0 ? `含變更單 ${numbers}，追加減相抵` : `含變更單 ${numbers} 合計${changeDirection(total)}`]
}

export function changeOrderDeltas(adjustments: PaymentAdjustment[] | undefined): ShareMoneyChange[] {
  const totals = new Map<number, number>()
  for (const adjustment of adjustments ?? []) {
    totals.set(adjustment.changeOrderNumber, (totals.get(adjustment.changeOrderNumber) ?? 0) + adjustment.amount)
  }
  return [...totals].filter(([, amount]) => amount !== 0).map(([number, amount]) => ({ number, amount }))
}
