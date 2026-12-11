import type { MilestoneTrigger, PaymentMilestone } from '../api/types.ts'

function monthDay(isoDate: string): string {
  const [, month, day] = isoDate.split('-')
  return `${Number(month)}/${Number(day)}`
}

export function triggerName(trigger: Pick<MilestoneTrigger, 'kind' | 'trade'>): string {
  return trigger.kind === 'accepted' ? '驗收完成' : `${trigger.trade ?? ''}完工`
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
