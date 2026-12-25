import type { Case, MilestoneTrigger, PaymentMilestone } from '../api/types.ts'
import { monthDay } from './dateText.ts'
import { formatDate, formatMoney } from './format.ts'
import { installmentLabel, paymentShortfall, reportedTransferTotal } from './payments.ts'
import { formatDay } from './schedule.ts'

export function triggerName(trigger: Pick<MilestoneTrigger, 'kind' | 'trade'>): string {
  if (trigger.kind === 'accepted') {
    return '驗收完成'
  }
  if (trigger.kind === 'quote_confirmed') {
    return '業主確認報價'
  }
  if (trigger.kind === 'agreement_signed') {
    return '業主簽設計委託單'
  }
  return `${trigger.trade ?? ''}${trigger.kind === 'trade_start' ? '進場' : '完工'}`
}

const reportedText = '，師傅已回報，你確認完工後就能請款'

export function triggerSettingLabel(trigger: MilestoneTrigger): string {
  const met = trigger.metOn ? `，${monthDay(trigger.metOn)} 已達成` : ''
  return `請款時機：${triggerName(trigger)}${trigger.reported ? reportedText : met}`
}

export function metConditionText({ trigger, retentionDue, retentionDueOn }: PaymentMilestone): string {
  if (retentionDue && retentionDueOn) {
    return `保留款到期 ${monthDay(retentionDueOn)}`
  }
  return trigger?.metOn ? `${triggerName(trigger)} ${monthDay(trigger.metOn)}` : ''
}

export const billingDueAnchor = 'billing-due'

export const milestoneSplitAnchor = 'milestone-split'

export function billingDuePath(caseId: number): string {
  return `/cases/${caseId}?tab=payments#${billingDueAnchor}`
}

export function installmentAnchor(id: number): string {
  return `payment-${id}`
}

export function installmentPath(caseId: number, id: number): string {
  return `/cases/${caseId}?tab=payments#${installmentAnchor(id)}`
}

export function transferReportPath({ id, summary }: Pick<Case, 'id' | 'summary'>): string {
  return summary.firstReportedMilestoneId ? installmentPath(id, summary.firstReportedMilestoneId) : `/cases/${id}?tab=payments`
}

export function billingReadyMilestones(milestones: PaymentMilestone[]): PaymentMilestone[] {
  return milestones.filter((milestone) => milestone.status === 'pending' && (milestone.trigger?.ready || milestone.retentionDue))
}

export function combinedBillingWaitText(milestones: PaymentMilestone[]): string {
  const waiting = milestones.filter((milestone) => milestone.status === 'pending' && milestone.trigger)
  if (waiting.length < 2 || billingReadyMilestones(waiting).length >= 2) {
    return ''
  }
  const unmet = [...new Set(waiting.filter((milestone) => !milestone.trigger?.ready).map((milestone) => triggerName(milestone.trigger as MilestoneTrigger)))]
  return `一起請款：要等 ${waiting.length} 期都到請款時機${unmet.length > 0 ? `（${unmet.join('、')}）` : ''}才會出現`
}

function plannedText(trigger: MilestoneTrigger, today: string): string {
  if (trigger.reported) {
    return reportedText
  }
  if (!trigger.expectedOn) {
    return ''
  }
  const day = formatDay(trigger.expectedOn)
  if (trigger.kind === 'trade_start') {
    return `，排在 ${day}`
  }
  return trigger.expectedOn < today ? `，排程到 ${day}，還沒回報完工` : `，排程到 ${day}`
}

export function unmetTriggerText(milestone: Pick<PaymentMilestone, 'status' | 'trigger'>, today: string): string {
  const { trigger } = milestone
  if (milestone.status !== 'pending' || !trigger?.kind || trigger.metOn) {
    return ''
  }
  return `還沒到請款時機：${triggerName(trigger)}${plannedText(trigger, today)}。`
}

function retentionNotDueText({ status, retentionMonths, retentionDueOn, retentionDue }: PaymentMilestone): string {
  if (status !== 'pending' || !retentionMonths || retentionDue) {
    return ''
  }
  const rule = `保留款還沒到期：驗收後 ${retentionMonths} 個月`
  return retentionDueOn ? `${rule}，${formatDate(retentionDueOn)} 起才可以請款。` : `${rule}才可以請款，這個案子還沒驗收。`
}

function followsWork({ kind, designAgreementId }: PaymentMilestone): boolean {
  return kind !== 'advance' && (kind !== 'design' || Boolean(designAgreementId))
}

function noTriggerText(milestone: PaymentMilestone): string {
  const { status, trigger, retentionMonths, name } = milestone
  if (status !== 'pending' || trigger?.kind || retentionMonths || !followsWork(milestone)) {
    return ''
  }
  return `沒有設定請款時機，請先確認「${name}」到了再請款。`
}

export function earlyRequestText(milestone: PaymentMilestone, today: string): string {
  return retentionNotDueText(milestone) || unmetTriggerText(milestone, today) || noTriggerText(milestone)
}

export function earlierUnpaidText(milestones: PaymentMilestone[], id: number): string {
  const position = milestones.findIndex((milestone) => milestone.id === id)
  const unpaid = milestones
    .slice(0, Math.max(position, 0))
    .filter((milestone) => milestone.requestedAt !== null)
    .map((milestone) => ({ name: installmentLabel(milestone), amount: paymentShortfall(milestone) - reportedTransferTotal(milestone) }))
    .filter(({ amount }) => amount > 0)
  if (unpaid.length === 0) {
    return ''
  }
  const total = formatMoney(unpaid.reduce((sum, { amount }) => sum + amount, 0))
  return unpaid.length === 1 ? `前面的「${unpaid[0].name}」還有 ${total} 沒收到` : `前面 ${unpaid.length} 期還有 ${total} 沒收到`
}
