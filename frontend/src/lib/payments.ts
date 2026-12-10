import type { Case, PaymentMilestone } from '../api/types.ts'
import { formatDate, formatMoney } from './format.ts'

export function paymentMessage(caseData: Pick<Case, 'name' | 'clientName'>, milestone: PaymentMilestone): string {
  const greeting = caseData.clientName ? `${caseData.clientName}您好` : '您好'
  const subject = `「${caseData.name}」${milestone.name}款 ${formatMoney(milestone.amount)}`
  if (milestone.status === 'overdue' && milestone.requestedAt) {
    return `${greeting}，${subject} 已於 ${formatDate(milestone.requestedAt)} 請款，目前還沒收到款項，想跟您確認一下，方便的話再麻煩安排，明細請看連結：`
  }
  return `${greeting}，${subject} 請款通知，明細請看連結：`
}
