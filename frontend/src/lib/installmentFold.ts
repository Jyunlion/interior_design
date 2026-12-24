import type { PaymentMilestone, Payments } from '../api/types.ts'
import { triggerName } from './billingTrigger.ts'
import { formatNearDate } from './format.ts'
import { roughTime } from './moneyLineState.ts'

export function nextInstallment(installments: PaymentMilestone[], due: PaymentMilestone[]): PaymentMilestone | undefined {
  const acting = due.length > 0 || installments.some(({ status }) => status !== 'pending' && status !== 'paid')
  return acting ? undefined : installments.find(({ status }) => status === 'pending')
}

function isUrgent({ status, transferReports = [] }: PaymentMilestone): boolean {
  return status === 'overdue' || status === 'partial' || (status !== 'paid' && transferReports.length > 0)
}

export function feesComeLast({ milestones, designFees }: Pick<Payments, 'milestones' | 'designFees'>): boolean {
  if (milestones.length === 0) {
    return false
  }
  return designFees.every(({ status }) => status === 'paid') || (milestones.some(isUrgent) && !designFees.some(isUrgent))
}

function conditionText({ trigger, retentionMonths, retentionDueOn }: PaymentMilestone): string {
  if (retentionMonths) {
    return retentionDueOn ? `保留款，${formatNearDate(retentionDueOn)} 起可請` : `保留款，驗收後 ${retentionMonths} 個月可請`
  }
  if (!trigger?.kind) {
    return ''
  }
  return trigger.reported ? `師傅回報${triggerName(trigger)}，等你確認` : `${triggerName(trigger)}後可請`
}

export function whenBillableText(milestone: PaymentMilestone, estimatedOn: string | undefined, today: string): string {
  const condition = conditionText(milestone)
  const estimate = estimatedOn ? roughTime(estimatedOn, today) : ''
  return [estimate ? condition.replace(/可請$/, '') : condition, estimate].filter(Boolean).join('，') || '還沒設定請款時機'
}
