import type { Selection } from '../api/types.ts'
import { changeOrderOutcome } from './crewIssues.ts'
import { formatNearDateTime } from './format.ts'
import { keptOriginal } from './selections.ts'

export function answerText({ status, inPersonAt, confirmedAt, confirmedBy, rejectedAt, rejectedBy }: Selection): string {
  if (status === 'confirmed' && confirmedAt) {
    return inPersonAt ? `${formatNearDateTime(inPersonAt)} 當面記下` : `${confirmedBy} 於 ${formatNearDateTime(confirmedAt)} 確認`
  }
  if (keptOriginal({ status, rejectedAt })) {
    return `${rejectedBy} 於 ${formatNearDateTime(rejectedAt ?? '')} 說維持原本的`
  }
  return status === 'rejected' && rejectedAt ? `${rejectedBy} 於 ${formatNearDateTime(rejectedAt)} 回覆都不喜歡` : ''
}

export function changeOrderText({ changeOrderId, changeOrderNumber, changeOrderStatus }: Selection): string {
  return changeOrderId ? changeOrderOutcome({ changeOrderNumber: changeOrderNumber ?? 0, changeOrderStatus: changeOrderStatus ?? '' }) : ''
}
