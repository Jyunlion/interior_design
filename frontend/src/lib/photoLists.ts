import type { CrewPhotoItem, PhotoList, PhotoListInput, ShareCrewPhotoItem } from '../api/types.ts'
import { sameTrade } from './tradeKey.ts'

export const maxPhotoListNames = 12
export const maxPhotoNameLength = 30
export const maxPhotosPerItem = 10

export type PhotoListDraft = {
  trade: string
  text: string
}

export function photoListAnchor(assignmentId: number): string {
  return `photo-list-${assignmentId}`
}

function splitTrades(trade: string): string[] {
  return trade
    .split(/[/、，,＋+&]/)
    .map((part) => part.trim())
    .filter(Boolean)
}

export function suggestedPhotoNames(lists: PhotoList[], trade: string): string[] {
  const trades = splitTrades(trade)
  const matching = lists.filter((list) => splitTrades(list.trade).some((listed) => trades.some((wanted) => sameTrade(listed, wanted))))
  return [...new Set(matching.flatMap((list) => list.names))].slice(0, maxPhotoListNames)
}

export function missingPhotoItems<T extends ShareCrewPhotoItem & Partial<Pick<CrewPhotoItem, 'waived'>>>(items: T[]): T[] {
  return items.filter((item) => !item.waived && item.photoIds.length === 0)
}

export function listedPhotoNames(assignments: { id: number; photoItems?: CrewPhotoItem[] }[], exceptId?: number): string[] {
  return assignments.filter((assignment) => assignment.id !== exceptId).flatMap((assignment) => (assignment.photoItems ?? []).map((item) => item.name))
}

export function photoListDrafts(lists: PhotoList[]): PhotoListDraft[] {
  return lists.map((list) => ({ trade: list.trade, text: list.names.join('\n') }))
}

export function parsePhotoLists(drafts: PhotoListDraft[]): { lists: PhotoListInput[] } | { error: string } {
  const lists: PhotoListInput[] = []
  for (const draft of drafts) {
    const trade = draft.trade.trim()
    const names = [...new Set(draft.text.split('\n').map((line) => line.trim()).filter(Boolean))]
    if (!trade && names.length === 0) {
      continue
    }
    if (!trade) {
      return { error: '拍照清單請填工種' }
    }
    if (names.length === 0) {
      return { error: `「${trade}」至少寫一項要拍的；不用拍請刪除這個工種` }
    }
    if (names.length > maxPhotoListNames) {
      return { error: `「${trade}」最多 ${maxPhotoListNames} 項` }
    }
    if (names.some((name) => name.length > maxPhotoNameLength)) {
      return { error: `「${trade}」每一項請在 ${maxPhotoNameLength} 字以內` }
    }
    if (lists.some((list) => list.trade === trade)) {
      return { error: `拍照清單的「${trade}」重複了` }
    }
    lists.push({ trade, names })
  }
  return { lists }
}
