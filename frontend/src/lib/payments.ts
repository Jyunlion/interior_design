import type { Case, MilestonePayment, PaymentMilestone } from '../api/types.ts'
import { clientGreeting } from './clientMessages.ts'
import { formatDate, formatMoney } from './format.ts'
import { formatDay } from './schedule.ts'

export function paymentLabel(name: string): string {
  return name.endsWith('款') ? name : `${name}款`
}

export function paymentDueText(milestone: Pick<PaymentMilestone, 'status' | 'dueOn'>): string {
  if (!milestone.dueOn || milestone.status === 'paid' || milestone.status === 'pending') {
    return ''
  }
  return milestone.status === 'overdue'
    ? `付款期限為 ${formatDay(milestone.dueOn)}，若已匯款請告知設計師，謝謝您`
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
