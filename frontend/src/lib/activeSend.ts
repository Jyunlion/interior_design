import type { PaymentMilestone } from '../api/types.ts'
import { taipeiDay } from './dateText.ts'
import { formatMoney } from './format.ts'
import { installmentLabel } from './installments.ts'
import { paymentShortfall } from './paymentText.ts'

export type SendTone = 'primary' | 'secondary'

export type ActiveSend = { kind: 'request' | 'reply'; id: number } | { kind: 'batch' | 'combined' | 'reminder' }

export function requestSubject(milestone: PaymentMilestone): string {
  return `${installmentLabel(milestone)} ${formatMoney(paymentShortfall(milestone))}`
}

export function requestLineLabel(milestone: PaymentMilestone, tone: SendTone): string {
  if (tone === 'primary') {
    return `傳到 LINE：${requestSubject(milestone)}`
  }
  return `${milestone.status === 'overdue' ? '提醒' : '再傳一次'}：${requestSubject(milestone)}`
}

export function latestUnsentId(milestones: PaymentMilestone[], alreadySent: (id: number) => boolean, today: string): number | undefined {
  const waiting = milestones.filter(({ id, status, shareToken, requestedAt }) => status === 'requested' && shareToken !== '' && requestedAt !== null && taipeiDay(requestedAt) === today && !alreadySent(id))
  return waiting.sort((a, b) => Date.parse(b.requestedAt ?? '') - Date.parse(a.requestedAt ?? ''))[0]?.id
}
