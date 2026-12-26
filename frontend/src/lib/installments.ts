import type { PaymentMilestone } from '../api/types.ts'

export function installmentLabel(installment: { name: string; label?: string }): string {
  return installment.label ?? installment.name
}

export function combinedPaymentTotal(milestones: Pick<PaymentMilestone, 'amount'>[]): number {
  return milestones.reduce((sum, milestone) => sum + milestone.amount, 0)
}

export function remainingAfterReports(outstanding: number, reported: number | undefined, transferReported: boolean | undefined): number {
  if (!transferReported) {
    return outstanding
  }
  return reported === undefined ? 0 : Math.max(outstanding - reported, 0)
}

export function billingReadyMilestones(milestones: PaymentMilestone[]): PaymentMilestone[] {
  return milestones.filter((milestone) => milestone.status === 'pending' && (milestone.trigger?.ready || milestone.retentionDue))
}
