import type { LinkOpen, PaymentMilestone } from '../api/types.ts'
import { formatShortDateTime } from './format.ts'

export function openedLabel(open: LinkOpen | undefined, reader = '業主'): string {
  if (!open) {
    return `${reader}還沒開啟連結`
  }
  const times = open.openCount > 1 ? `，共開了 ${open.openCount} 次` : ''
  return `${reader} ${formatShortDateTime(open.firstOpenedAt)} 已讀${times}`
}

export function receiptOpenedLabel(open: LinkOpen | undefined, milestone: Pick<PaymentMilestone, 'paidAt' | 'paidRecordedAt'>): string {
  const paidSince = milestone.paidRecordedAt ?? milestone.paidAt
  if (!open || !paidSince || Date.parse(open.lastOpenedAt) <= Date.parse(paidSince)) {
    return '業主還沒開啟收據'
  }
  return `業主 ${formatShortDateTime(open.lastOpenedAt)} 已開啟收據`
}
