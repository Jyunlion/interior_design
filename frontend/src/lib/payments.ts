import type { Case, PaymentMilestone } from '../api/types.ts'
import { formatDate, formatMoney } from './format.ts'

export function paymentLabel(name: string): string {
  return name.endsWith('款') ? name : `${name}款`
}

export function paymentMessage(caseData: Pick<Case, 'name' | 'clientName'>, milestone: PaymentMilestone): string {
  const greeting = caseData.clientName ? `${caseData.clientName}您好` : '您好'
  const subject = `「${caseData.name}」${paymentLabel(milestone.name)} ${formatMoney(milestone.amount)}`
  if (milestone.status === 'overdue' && milestone.requestedAt) {
    return `${greeting}，${subject} 已於 ${formatDate(milestone.requestedAt)} 請款，目前還沒收到款項，想跟您確認一下，方便的話再麻煩安排，明細請看連結：`
  }
  return `${greeting}，${subject} 請款通知，明細請看連結：`
}

export function receiptMessage(caseData: Pick<Case, 'name' | 'clientName'>, milestone: PaymentMilestone): string {
  const greeting = caseData.clientName ? `${caseData.clientName}您好` : '您好'
  const received = `「${caseData.name}」${paymentLabel(milestone.name)} ${formatMoney(milestone.paidAmount)} 已於 ${formatDate(milestone.paidAt)} 收到`
  const number = milestone.receiptNo ? `（發票／收據號碼 ${milestone.receiptNo}）` : ''
  return `${greeting}，${received}，謝謝您！收款收據${number}請看連結：`
}
