import type { PaymentMilestone } from '../api/types.ts'
import { stageSpans, type TapeStage } from './installmentTape.ts'
import { daysBetween } from './todos.ts'
import { paymentShortfall } from './paymentText.ts'

export function tapeStages(milestones: PaymentMilestone[], total: number, ready: PaymentMilestone[]): TapeStage[] {
  const amounts = milestones.map(({ amount }) => amount)
  return stageSpans(amounts, total).map((span, index) => {
    const milestone = milestones[index]
    const { id, amount, paidAmount, status, requestedAt } = milestone
    const collected = status === 'paid' ? amount : Math.min(paidAmount, amount)
    return {
      ...span,
      id,
      number: index + 1,
      paid: amount > 0 ? (collected / amount) * 100 : 0,
      state: requestedAt ? 'billed' : ready.includes(milestone) ? 'ready' : 'later',
    }
  })
}

export function sumAmounts(milestones: Pick<PaymentMilestone, 'amount'>[]): number {
  return milestones.reduce((sum, { amount }) => sum + amount, 0)
}

export type OwedNow = { waiting: PaymentMilestone[]; total: number; lateDays: number }

export function owedNow(milestones: PaymentMilestone[], today: string): OwedNow {
  const waiting = milestones.filter(({ status }) => status !== 'paid' && status !== 'pending')
  return {
    waiting,
    total: waiting.reduce((sum, milestone) => sum + paymentShortfall(milestone), 0),
    lateDays: Math.max(0, ...waiting.map((milestone) => lateDaysOf(milestone, today))),
  }
}

export function lateDaysOf({ status, dueOn }: Pick<PaymentMilestone, 'status' | 'dueOn'>, today: string): number {
  return dueOn && status !== 'paid' && status !== 'pending' ? Math.max(0, daysBetween(dueOn, today)) : 0
}

type StageFocus = { justRequested?: PaymentMilestone; ready: PaymentMilestone[]; unsentId?: number; next?: PaymentMilestone; stages: PaymentMilestone[] }

export function stageToOpen({ justRequested, ready, unsentId, next, stages }: StageFocus): PaymentMilestone | undefined {
  const unpaid = stages.filter(({ status }) => status !== 'paid')
  return (
    justRequested ??
    unpaid.find(({ transferReports = [] }) => transferReports.length > 0) ??
    unpaid.find(({ paidAmount }) => paidAmount > 0) ??
    ready[0] ??
    unpaid.find(({ id }) => id === unsentId) ??
    unpaid.find(({ status }) => status === 'overdue') ??
    unpaid.find(({ status }) => status === 'requested') ??
    next
  )
}
