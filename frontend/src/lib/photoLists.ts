import type { CrewPhotoItem, PhotoList, ShareCrewPhotoItem } from '../api/types.ts'
import { linesForTrade } from './tradeLists.ts'
import type { TradeTemplateRules } from './tradeTemplates.ts'

export const maxPhotoListNames = 12
export const maxPhotoNameLength = 30
export const maxPhotosPerItem = 10

export function photoListAnchor(assignmentId: number): string {
  return `photo-list-${assignmentId}`
}

const toTradeLines = (lists: PhotoList[]) => lists.map((list) => ({ trade: list.trade, lines: list.names }))

export function suggestedPhotoNames(lists: PhotoList[], trade: string): string[] {
  return linesForTrade(toTradeLines(lists), trade, maxPhotoListNames)
}

export function missingPhotoItems<T extends ShareCrewPhotoItem & Partial<Pick<CrewPhotoItem, 'waived'>>>(items: T[]): T[] {
  return items.filter((item) => !item.waived && item.photoIds.length === 0)
}

export function owedPhotoItems<T extends ShareCrewPhotoItem & Partial<Pick<CrewPhotoItem, 'waived'>>>(items: T[]): T[] {
  return missingPhotoItems(items).filter((item) => !item.answer)
}

export function answeredPhotoItems<T extends ShareCrewPhotoItem & Partial<Pick<CrewPhotoItem, 'waived'>>>(items: T[]): T[] {
  return missingPhotoItems(items).filter((item) => item.answer)
}

export const notDoneThisTime = '這次沒做這項'

export function ownAnswerText(answer: string): string {
  return answer === notDoneThisTime ? '你說這次沒做，等設計師確認' : `你說「${answer}」，等設計師確認`
}

export function listedPhotoNames(assignments: { id: number; photoItems?: CrewPhotoItem[] }[], exceptId?: number): string[] {
  return assignments.filter((assignment) => assignment.id !== exceptId).flatMap((assignment) => (assignment.photoItems ?? []).map((item) => item.name))
}

export const photoListRules: TradeTemplateRules = {
  maxTrades: 20,
  maxLines: maxPhotoListNames,
  maxLength: maxPhotoNameLength,
  unit: '項',
  linesName: '要拍的項目',
  noLines: '至少寫一項要拍的；不用拍請刪除這個工種',
  duplicated: (trade) => `「${trade}」已經有了，請加在那一列`,
  sameTrade: (listed, trade) => listed === trade,
}
