import type { CrewPhotoItem, PhotoList, PhotoListInput, ShareCrewPhotoItem } from '../api/types.ts'
import { linesForTrade, parseTradeLines, tradeLinesDrafts, type TradeLinesDraft } from './tradeLists.ts'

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

export function photoListDrafts(lists: PhotoList[]): TradeLinesDraft[] {
  return tradeLinesDrafts(toTradeLines(lists))
}

export function parsePhotoLists(drafts: TradeLinesDraft[]): { lists: PhotoListInput[] } | { error: string } {
  const parsed = parseTradeLines(drafts, {
    maxLines: maxPhotoListNames,
    maxLength: maxPhotoNameLength,
    noTrade: '拍照清單請填工種',
    noLines: (trade) => `「${trade}」至少寫一項要拍的；不用拍請刪除這個工種`,
    duplicated: (trade) => `拍照清單的「${trade}」重複了`,
    isDuplicate: (listed, trade) => listed === trade,
  })
  return 'error' in parsed ? parsed : { lists: parsed.lists.map((list) => ({ trade: list.trade, names: list.lines })) }
}
