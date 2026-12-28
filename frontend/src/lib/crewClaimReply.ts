import type { CrewClaim } from '../api/types.ts'
import { formatMoney } from './format.ts'
import { toCrew } from './myWords.ts'
import { shortfallReason } from './crewClaimStatus.ts'

export const shortfallReasons = ['這期先付一部分', '有項目還沒做完', '材料費另外算', '超過議定的工錢']

export function crewClaimReply(
  claim: Pick<CrewClaim, 'crewName' | 'claimant' | 'amount' | 'status' | 'returnReason'> & Partial<Pick<CrewClaim, 'expensePaid' | 'expenseAmount' | 'adjustReason'>>,
): string {
  const asked = `您請款的 ${formatMoney(claim.amount)}`
  if (claim.status === 'returned') {
    return toCrew(claim.crewName || claim.claimant, `${asked} 先退回：${claim.returnReason}。麻煩在連結按「修改後重送」，謝謝！連結：`)
  }
  const adjusted = claim.expenseAmount != null && claim.expenseAmount !== claim.amount
  if (adjusted) {
    const reason = shortfallReason(claim)
    const why = reason && `（${reason}）`
    return toCrew(claim.crewName || claim.claimant, `${asked}，我核對後記 ${formatMoney(claim.expenseAmount ?? 0)}${why}，${claim.expensePaid ? '也付款了' : '付款後連結會顯示「已付款」'}。連結：`)
  }
  if (claim.expensePaid) {
    return toCrew(claim.crewName || claim.claimant, `${asked} 我核對好也付款了，連結會顯示「已付款」。連結：`)
  }
  return toCrew(claim.crewName || claim.claimant, `${asked} 我核對好也記帳了，付款後連結會顯示「已付款」。連結：`)
}
