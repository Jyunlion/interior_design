import type { ClientFeedbackInput } from '../api/types.ts'
import { clientGreeting, type MessageCase } from './clientMessages.ts'
import { taipeiDay } from './dateText.ts'
import { formatDay } from './schedule.ts'

export const clientFeedbackAnchor = 'client-feedback'
export const caseFeedbackAnchor = 'case-feedback'
export const maxFeedbackComment = 500
export const maxFeedbackName = 30
export const feedbackRatings = [1, 2, 3, 4, 5] as const

export const ratingLabels: Record<number, string> = {
  1: '不滿意',
  2: '有待加強',
  3: '普通',
  4: '滿意',
  5: '非常滿意',
}

export const emptyFeedback: ClientFeedbackInput = { rating: 0, comment: '', displayName: '', consentPhotos: false, consentQuote: false }

export function stars(rating: number): string {
  const filled = Math.max(0, Math.min(5, Math.round(rating)))
  return '★'.repeat(filled) + '☆'.repeat(5 - filled)
}

export function ratingText(rating: number): string {
  return `${rating} 星・${ratingLabels[rating] ?? ''}`
}

export function averageRating(ratings: number[]): string {
  if (ratings.length === 0) {
    return ''
  }
  const tenths = Math.round((ratings.reduce((sum, rating) => sum + rating, 0) * 10) / ratings.length)
  return (tenths / 10).toFixed(1)
}

export function editableUntilText(iso: string | null): string {
  return iso ? formatDay(taipeiDay(iso)) : ''
}

export function feedbackRequestMessage(caseData: MessageCase, link: string): string {
  return `${clientGreeting(caseData)}，「${caseData.name}」已經完工驗收，謝謝您這段時間的信任與配合！方便的話想請您花一分鐘在進度連結留下評分和想說的話，好的地方讓我們繼續保持，不足的地方我們也會改進。如果願意讓我把完工照片與前後對照照片（不含地址與姓名）放進作品集，也可以在同一頁勾選，謝謝！\n${link}`
}

export function consentText(consent: boolean): string {
  return consent ? '同意' : '未同意'
}
