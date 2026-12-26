import type { CrewClaim, ShareCrewClaimStatus } from '../api/types.ts'

const statusLabels: Record<ShareCrewClaimStatus, string> = {
  pending: '待核對',
  recorded: '已記帳',
  paid: '已付款',
  returned: '退回',
  withdrawn: '已撤回',
}

const statusBadges: Record<ShareCrewClaimStatus, string> = {
  pending: 'open',
  recorded: 'sent',
  paid: 'paid',
  returned: 'rejected',
  withdrawn: 'draft',
}

export function claimStatusLabel(status: ShareCrewClaimStatus): string {
  return statusLabels[status]
}

export function claimStatusBadge(status: ShareCrewClaimStatus): string {
  return statusBadges[status]
}

export function designerClaimStatus(claim: Pick<CrewClaim, 'status' | 'expensePaid'>): ShareCrewClaimStatus {
  return claim.status === 'recorded' && claim.expensePaid ? 'paid' : claim.status
}

export function shortfallReason({ amount, expenseAmount, adjustReason }: Pick<CrewClaim, 'amount' | 'expenseAmount' | 'adjustReason'>): string {
  return expenseAmount != null && expenseAmount < amount ? (adjustReason ?? '') : ''
}
