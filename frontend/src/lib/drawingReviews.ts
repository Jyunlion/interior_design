import type { DrawingReviewAudience, DrawingReviewItem } from '../api/types.ts'
import { toCaseClient, type MessageCase } from './clientMessages.ts'
import { toCrew } from './myWords.ts'

export const reviewAudiences: { key: DrawingReviewAudience; label: string }[] = [
  { key: 'client', label: '問業主' },
  { key: 'crew', label: '問師傅' },
  { key: 'self', label: '自己檢查' },
]

export function reviewKindLabel(item: Pick<DrawingReviewItem, 'kind'>): string {
  return item.kind === 'improve' ? '可以改善' : '請確認'
}

export function groupReviewItems(items: DrawingReviewItem[]) {
  return reviewAudiences.map((audience) => ({ ...audience, items: items.filter((item) => item.audience === audience.key) })).filter((group) => group.items.length > 0)
}

function numberedLines(items: Pick<DrawingReviewItem, 'area' | 'title'>[]): string {
  return items.map((item, index) => `${index + 1}. ${item.area && !item.title.includes(item.area) ? `${item.area}：` : ''}${item.title}`).join('\n')
}

export function reviewClientMessage(caseData: MessageCase, items: Pick<DrawingReviewItem, 'area' | 'title'>[]): string {
  return toCaseClient(caseData, `「${caseData.name}」的圖面有幾件事想跟您確認：\n${numberedLines(items)}`)
}

export function reviewCrewMessage(caseData: Pick<MessageCase, 'name'>, items: Pick<DrawingReviewItem, 'area' | 'title'>[]): string {
  return toCrew('', `「${caseData.name}」有幾件事想先跟您確認：\n${numberedLines(items)}`)
}
