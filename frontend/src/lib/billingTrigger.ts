import type { MilestoneTrigger, PaymentMilestone } from '../api/types.ts'

function monthDay(isoDate: string): string {
  const [, month, day] = isoDate.split('-')
  return `${Number(month)}/${Number(day)}`
}

export function triggerName(trigger: Pick<MilestoneTrigger, 'kind' | 'trade'>): string {
  if (trigger.kind === 'accepted') {
    return '驗收完成'
  }
  if (trigger.kind === 'quote_confirmed') {
    return '業主確認報價'
  }
  return `${trigger.trade ?? ''}${trigger.kind === 'trade_start' ? '進場' : '完工'}`
}

export function triggerSettingLabel(trigger: MilestoneTrigger): string {
  const met = trigger.metOn ? `，${monthDay(trigger.metOn)} 已達成` : ''
  return `請款時機：${triggerName(trigger)}${met}`
}

export function billingReadyLabel(milestone: PaymentMilestone): string {
  const trigger = milestone.trigger
  if (!trigger?.metOn) {
    return `可以請款：${milestone.name}`
  }
  return `可以請款：${milestone.name}（${triggerName(trigger)} ${monthDay(trigger.metOn)}）`
}

export function billingReadyMilestones(milestones: PaymentMilestone[]): PaymentMilestone[] {
  return milestones.filter((milestone) => milestone.trigger?.ready && milestone.status === 'pending')
}

export function combinedBillingWaitText(milestones: PaymentMilestone[]): string {
  const waiting = milestones.filter((milestone) => milestone.status === 'pending' && milestone.trigger)
  if (waiting.length < 2 || billingReadyMilestones(waiting).length >= 2) {
    return ''
  }
  const unmet = [...new Set(waiting.filter((milestone) => !milestone.trigger?.ready).map((milestone) => triggerName(milestone.trigger as MilestoneTrigger)))]
  return `一起請款：要等 ${waiting.length} 期都到請款時機${unmet.length > 0 ? `（${unmet.join('、')}）` : ''}才會出現`
}
