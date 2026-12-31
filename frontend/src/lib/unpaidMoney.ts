import type { Payments } from '../api/types.ts'
import { paymentShortfall } from './paymentText.ts'

export type UnpaidMoney = { asked: number; notAsked: number }

export function unpaidMoney({ milestones, designFees, advances, unbilledAdvances }: Pick<Payments, 'milestones' | 'designFees' | 'advances' | 'unbilledAdvances'>, contractTotal: number): UnpaidMoney {
  const every = [...milestones, ...designFees, ...advances]
  const left = (asked: boolean) => every.filter(({ status }) => (status !== 'pending') === asked).reduce((sum, milestone) => sum + paymentShortfall(milestone), 0)
  const planned = milestones.reduce((sum, { amount }) => sum + amount, 0)
  const notPlanned = Math.max(contractTotal - planned, 0)
  return { asked: left(true), notAsked: left(false) + notPlanned + unbilledAdvances.reduce((sum, { amount }) => sum + amount, 0) }
}
