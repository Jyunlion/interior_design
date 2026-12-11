import type { Case, DismissedTransferReport, MilestonePayment, PaymentMethod, PaymentMilestone, TransferReport } from '../api/types.ts'
import { clientGreeting } from './clientMessages.ts'
import { formatDate, formatMoney } from './format.ts'
import { formatDay } from './schedule.ts'

export function paymentLabel(name: string): string {
  return name.endsWith('款') ? name : `${name}款`
}

export function paymentDueText(milestone: Pick<PaymentMilestone, 'status' | 'dueOn'>, action = '我已匯款'): string {
  if (!milestone.dueOn || milestone.status === 'paid' || milestone.status === 'pending') {
    return ''
  }
  return milestone.status === 'overdue'
    ? `付款期限為 ${formatDay(milestone.dueOn)}，若已匯款請按「${action}」告訴設計師，謝謝您`
    : `請於 ${formatDay(milestone.dueOn)}前付款`
}

type Balance = Pick<PaymentMilestone, 'amount' | 'paidAmount' | 'status'>

export function paymentShortfall(milestone: Balance): number {
  return milestone.status === 'paid' ? 0 : Math.max(milestone.amount - milestone.paidAmount, 0)
}

export function paymentBalanceText(milestone: Balance & Pick<PaymentMilestone, 'waivedAmount'>): string {
  if (milestone.status !== 'paid') {
    return milestone.paidAmount > 0 ? `已收 ${formatMoney(milestone.paidAmount)}，尚差 ${formatMoney(paymentShortfall(milestone))}` : ''
  }
  if (milestone.waivedAmount) {
    return `差額 ${formatMoney(milestone.waivedAmount)} 已折讓不再收`
  }
  return milestone.paidAmount > milestone.amount ? `溢收 ${formatMoney(milestone.paidAmount - milestone.amount)}` : ''
}

export function latestPayment(milestone: Pick<PaymentMilestone, 'payments'>): MilestonePayment | undefined {
  const payments = milestone.payments ?? []
  return payments[payments.length - 1]
}

export function paymentMessage(caseData: Pick<Case, 'name' | 'clientName'>, milestone: PaymentMilestone): string {
  const greeting = clientGreeting(caseData)
  if (milestone.paidAmount > 0) {
    const due = milestone.dueOn ? `，請於 ${formatDay(milestone.dueOn)}前付款` : ''
    const late = milestone.status === 'overdue' ? `（付款期限${milestone.dueOn ? ` ${formatDay(milestone.dueOn)}` : '已過'}），方便的話再麻煩安排` : due
    return `${greeting}，「${caseData.name}」${paymentLabel(milestone.name)} ${formatMoney(milestone.amount)} 已收到 ${formatMoney(milestone.paidAmount)}，謝謝您！尚待付款 ${formatMoney(paymentShortfall(milestone))}${late}，明細請看連結：`
  }
  const subject = `「${caseData.name}」${paymentLabel(milestone.name)} ${formatMoney(milestone.amount)}`
  if (milestone.status === 'overdue' && milestone.requestedAt) {
    const due = milestone.dueOn ? `（付款期限 ${formatDay(milestone.dueOn)}）` : ''
    return `${greeting}，${subject} 已於 ${formatDate(milestone.requestedAt)} 請款${due}，目前還沒收到款項，想跟您確認一下，方便的話再麻煩安排，明細請看連結：`
  }
  const due = milestone.dueOn ? `，請於 ${formatDay(milestone.dueOn)}前付款` : ''
  return `${greeting}，${subject} 請款通知${due}，明細請看連結：`
}

export function receiptMessage(caseData: Pick<Case, 'name' | 'clientName'>, milestone: PaymentMilestone): string {
  const greeting = clientGreeting(caseData)
  const latest = latestPayment(milestone)
  const amount = latest?.amount ?? milestone.paidAmount
  const paidOn = latest?.paidOn ?? milestone.paidAt
  const receiptNo = latest?.receiptNo || milestone.receiptNo
  const received = `「${caseData.name}」${paymentLabel(milestone.name)} ${formatMoney(amount)} 已於 ${formatDate(paidOn)} 收到`
  const number = receiptNo ? `（發票／收據號碼 ${receiptNo}）` : ''
  const shortfall = paymentShortfall(milestone)
  const rest = shortfall > 0 ? `本期尚待付款 ${formatMoney(shortfall)}，` : ''
  return `${greeting}，${received}，謝謝您！${rest}收款收據${number}請看連結：`
}

export function monthDayInTaipei(iso: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', month: 'numeric', day: 'numeric' }).formatToParts(new Date(iso))
  const part = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((p) => p.type === type)?.value ?? '')
  return `${part('month')}/${part('day')}`
}

export function reportedTransferTotal(milestone: Pick<PaymentMilestone, 'transferReports'>): number {
  return (milestone.transferReports ?? []).reduce((sum, report) => sum + report.amount, 0)
}

export function transferPendingText(amount: number | undefined): string {
  return amount ? `已回報匯款 ${formatMoney(amount)}，等待設計師確認` : '已回報匯款，等待設計師確認'
}

export function remainingAfterReports(outstanding: number, reported: number | undefined, transferReported: boolean | undefined): number {
  if (!transferReported) {
    return outstanding
  }
  return reported === undefined ? 0 : Math.max(outstanding - reported, 0)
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

export function transferReportSummary(report: TransferReport): string {
  const last5 = report.accountLast5 ? `（末五碼 ${report.accountLast5}）` : ''
  return `${report.reportedBy} ${monthDayInTaipei(report.reportedAt)} 回報已匯款 ${formatMoney(report.amount)}${last5}`
}

export function suggestedTransferAmount(milestone: Pick<PaymentMilestone, 'amount' | 'paidAmount' | 'status' | 'transferReports'>): number {
  const shortfall = paymentShortfall(milestone)
  const reported = reportedTransferTotal(milestone)
  return shortfall - reported > 0 ? shortfall - reported : shortfall
}

export const paymentMethods: { value: Exclude<PaymentMethod, ''>; label: string }[] = [
  { value: 'transfer', label: '匯款' },
  { value: 'cash', label: '現金' },
  { value: 'check', label: '支票' },
  { value: 'other', label: '其他' },
]

export function paymentMethodLabel(method: PaymentMethod | undefined): string {
  return paymentMethods.find((option) => option.value === method)?.label ?? '未記錄'
}

export function paymentMethodText(payment: { method?: PaymentMethod; accountLast5?: string }): string {
  const label = paymentMethods.find((method) => method.value === payment.method)?.label ?? ''
  if (label === '' || !payment.accountLast5) {
    return label
  }
  return `${label}（末五碼 ${payment.accountLast5}）`
}

export const dismissReasons = ['尚未收到這筆款項', '金額不符', '重複回報']

export const maxDismissReasonLength = 100

export function dismissedReportNotice(report: DismissedTransferReport): string {
  const reason = report.reason ? `：${report.reason}` : ''
  return `設計師尚未確認您 ${monthDayInTaipei(report.reportedAt)} 回報的 ${formatMoney(report.amount)}${reason}。如已匯款，請按「重新回報」並附上轉帳截圖`
}

export function dismissedReportBrief(report: DismissedTransferReport): string {
  const reason = report.reason ? `：${report.reason}` : ''
  return `設計師尚未確認您 ${monthDayInTaipei(report.reportedAt)} 回報的 ${formatMoney(report.amount)}${reason}`
}

export function dismissedReportMessage(caseData: Pick<Case, 'name' | 'clientName'>, milestone: Pick<PaymentMilestone, 'name'>, report: DismissedTransferReport): string {
  const reason = report.reason ? `：${report.reason}` : ''
  return `${clientGreeting(caseData)}，「${caseData.name}」${paymentLabel(milestone.name)}您 ${monthDayInTaipei(report.reportedAt)} 回報的匯款 ${formatMoney(report.amount)}，我這邊還沒辦法確認${reason}。如果已經匯款，麻煩回傳轉帳明細或帳號末五碼給我，謝謝您！付款資訊請看連結：`
}

export const maxPaymentDeleteReasonLength = 100

export function paymentDeleteEffects(
  milestone: Pick<PaymentMilestone, 'amount' | 'paidAmount' | 'waivedAmount'>,
  payment: Pick<MilestonePayment, 'amount'>,
): string[] {
  const remaining = Math.max(milestone.paidAmount - payment.amount, 0)
  const status =
    remaining >= milestone.amount
      ? '這期仍然收清'
      : remaining > 0
        ? `這期變回「部分收款」，尚差 ${formatMoney(milestone.amount - remaining)}`
        : '這期變回「已請款」，超過付款期限會顯示逾期'
  return [
    `這期已收從 ${formatMoney(milestone.paidAmount)} 變成 ${formatMoney(remaining)}；${status}`,
    ...(milestone.waivedAmount && remaining < milestone.amount ? [`原本的折讓 ${formatMoney(milestone.waivedAmount)} 會一併取消`] : []),
    '業主的收據連結、應收帳款、月報、帳務 CSV 與現金流都會扣掉這筆',
    '如果這筆是從業主的匯款回報確認的，回報會回到待確認',
    '已送出但業主還沒確認的結算單，要重新產生再傳',
  ]
}
