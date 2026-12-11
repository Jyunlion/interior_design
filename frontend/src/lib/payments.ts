import type { Case, PaymentMilestone } from '../api/types.ts'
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

export function paymentMessage(caseData: Pick<Case, 'name' | 'clientName'>, milestone: PaymentMilestone): string {
  const greeting = clientGreeting(caseData)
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
  const received = `「${caseData.name}」${paymentLabel(milestone.name)} ${formatMoney(milestone.paidAmount)} 已於 ${formatDate(milestone.paidAt)} 收到`
  const number = milestone.receiptNo ? `（發票／收據號碼 ${milestone.receiptNo}）` : ''
  return `${greeting}，${received}，謝謝您！收款收據${number}請看連結：`
}
