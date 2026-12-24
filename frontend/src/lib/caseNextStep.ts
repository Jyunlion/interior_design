import type { Payments } from '../api/types.ts'
import { billingDuePath, billingReadyMilestones } from './billingTrigger.ts'
import { formatMoney } from './format.ts'
import { combinedPaymentTotal, installmentLabel } from './payments.ts'

export type NextStep = { label: string; about?: string; to: string }

type Progress = {
  caseId: number
  payments: Pick<Payments, 'designFees' | 'milestones'>
  confirmed: boolean
  accepted: boolean
  scheduled: boolean
}

export function nextStepAfterSigning({ caseId, payments: { designFees, milestones }, confirmed, accepted, scheduled }: Progress): NextStep | null {
  const due = billingReadyMilestones([...designFees, ...milestones])
  if (due.length > 0) {
    const periods = due.length > 1 ? ` ${due.length} 期` : ''
    return { label: `去請款${periods} ${formatMoney(combinedPaymentTotal(due))}`, about: due.map(installmentLabel).join('、'), to: billingDuePath(caseId) }
  }
  if (!confirmed || accepted) {
    return null
  }
  if (milestones.length === 0) {
    return { label: '設定付款分期，才能請款', to: `/cases/${caseId}?tab=payments` }
  }
  return scheduled ? null : { label: '排工班', to: `/cases/${caseId}?tab=schedule&add=crew` }
}
