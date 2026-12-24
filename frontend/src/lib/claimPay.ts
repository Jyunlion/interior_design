import type { CrewClaimPay } from '../api/types.ts'
import { formatMoney } from './format.ts'
import { countedPay, payBalance, type PayBalance } from './payBalance.ts'

type PaidClaim = { amount: number; pay?: CrewClaimPay }

export type ClaimStanding = PayBalance & { agreed: number; paid: number; unpaid: number }

export function countedBefore({ charged, direct }: CrewClaimPay, amount: number): number {
  return countedPay({ claimed: charged - amount, direct })
}

export function claimStanding({ amount, pay }: PaidClaim, asking = amount): ClaimStanding | null {
  if (!pay || pay.agreed === null) {
    return null
  }
  const others = countedBefore(pay, amount)
  return { agreed: pay.agreed, paid: pay.paid, unpaid: Math.max(0, others - pay.paid), left: payBalance(pay.agreed, others).left, over: payBalance(pay.agreed, others + asking).over }
}

export function claimOver(claim: PaidClaim): number {
  return claimStanding(claim)?.over ?? 0
}

export function agreedLabel({ dayRate, workerDays }: CrewClaimPay): string {
  return dayRate ? `點工 ${workerDays} 工 × ${formatMoney(dayRate)}` : '議定'
}
