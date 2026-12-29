import type { LinkState, PaymentMilestone } from '../api/types.ts'
import { formatShortDateTime } from './format.ts'

export type SendPhase = 'unknown' | 'unsent' | 'sent' | 'seen'

export function sendPhase(link: LinkState | undefined): SendPhase {
  if (link?.firstOpenedAt) {
    return 'seen'
  }
  if (!link || (link.sendUnknown && !link.sentAt)) {
    return 'unknown'
  }
  return link.sentAt ? 'sent' : 'unsent'
}

export function sentAtText(sentAt: string): string {
  return `已傳 ${formatShortDateTime(sentAt)}`
}

export function openedLabel(link: LinkState | undefined, reader = '業主'): string {
  if (!link) {
    return ''
  }
  if (link.firstOpenedAt) {
    const times = link.openCount > 1 ? `，共開了 ${link.openCount} 次` : ''
    return `${reader}看過 ${formatShortDateTime(link.firstOpenedAt)}${times}`
  }
  if (link.sentAt) {
    return `${sentAtText(link.sentAt)}，${reader}還沒看`
  }
  return link.sendUnknown ? `${reader}還沒開啟連結` : `還沒傳給${reader}`
}

export function receiptOpenedLabel(link: LinkState | undefined, milestone: Pick<PaymentMilestone, 'paidAt' | 'paidRecordedAt'>): string {
  const paidSince = milestone.paidRecordedAt ?? milestone.paidAt
  if (!link?.lastOpenedAt || !paidSince || Date.parse(link.lastOpenedAt) <= Date.parse(paidSince)) {
    return '業主還沒開啟收據'
  }
  return `業主 ${formatShortDateTime(link.lastOpenedAt)} 已開啟收據`
}
