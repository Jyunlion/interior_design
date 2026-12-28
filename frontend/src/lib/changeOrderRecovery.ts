import type { LineItem, Selection } from '../api/types.ts'
import { blankItem, toDraftItems, type DraftItem } from './items.ts'
import { selectionTitle } from './selectionDecisions.ts'

export type ChangeOrderRecovery = {
  drafts: DraftItem[]
  reason: string
  takenBack: string[]
  keptByHand: string[]
}

function sameLine(draft: DraftItem, saved: DraftItem): boolean {
  const { key: _draftKey, ...typed } = draft
  const { key: _savedKey, ...loaded } = saved
  return JSON.stringify(typed) === JSON.stringify(loaded)
}

function stillPicked(selection: Selection | undefined, orderId: number): boolean {
  return selection?.status === 'confirmed' && (!selection.changeOrderId || selection.changeOrderId === orderId)
}

export function recoverChangeOrder(typed: { drafts: DraftItem[]; reason: string }, saved: { id: number; items: LineItem[] }, selections: Selection[]): ChangeOrderRecovery {
  const loaded = toDraftItems(saved.items)
  const gone = (item: DraftItem) => Boolean(item.selectionId) && !stillPicked(selections.find((selection) => selection.id === item.selectionId), saved.id)
  const untouched = (item: DraftItem) => loaded.some((line) => sameLine(item, line))
  const kept = typed.drafts.filter((item) => !gone(item) || !untouched(item)).map((item) => (gone(item) ? { ...item, selectionId: undefined } : item))
  const goneIds = new Set(typed.drafts.filter(gone).map((item) => item.selectionId))
  const goneReasons = selections.filter((selection) => goneIds.has(selection.id)).map((selection) => `${`${selection.location} ${selection.item}`.trim()}：${selection.spec}`)
  return {
    drafts: kept.length > 0 ? kept : [blankItem()],
    reason: typed.reason
      .split('\n')
      .filter((line) => !goneReasons.includes(line))
      .join('\n'),
    takenBack: typed.drafts.filter(gone).map((item) => {
      const selection = selections.find((entry) => entry.id === item.selectionId)
      return selection ? selectionTitle(selection) : item.name
    }),
    keptByHand: typed.drafts.filter((item) => gone(item) && !untouched(item)).map((item) => item.name),
  }
}
