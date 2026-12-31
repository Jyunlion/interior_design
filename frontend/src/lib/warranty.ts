import type { Case, Warranty, WarrantyItemInput } from '../api/types.ts'
import { parseWholeNumber } from './format.ts'
import { slashDate } from './dateText.ts'
import { toCaseClient } from './myWords.ts'

export function warrantyCheckinMessage(caseData: Pick<Case, 'name' | 'clientName'>, warranty: Warranty, link: string): string {
  return toCaseClient(caseData, `「${caseData.name}」的保固將在 ${slashDate(warranty.endsOn)} 到期。到期前想請您在家裡看看有沒有需要處理的地方（漏水、門片、五金等），有的話直接在進度連結的「保固報修」拍照回報，我們會安排處理，謝謝！\n${link}`)
}

export type WarrantyItemDraft = {
  trade: string
  months: string
  note: string
}

export const commonWarrantyItems: WarrantyItemDraft[] = [
  { trade: '防水', months: '60', note: '' },
  { trade: '水電', months: '24', note: '' },
  { trade: '系統櫃', months: '24', note: '' },
  { trade: '木作', months: '12', note: '' },
  { trade: '油漆', months: '12', note: '' },
]

export function withCommonWarranty(current: WarrantyItemDraft[]): WarrantyItemDraft[] {
  const present = new Set(current.map((item) => item.trade.trim()))
  const kept = current.filter((item) => item.trade.trim() || item.months.trim() || item.note.trim())
  return [...kept, ...commonWarrantyItems.filter((item) => !present.has(item.trade))]
}

export function warrantyItemDrafts(items: WarrantyItemInput[]): WarrantyItemDraft[] {
  return items.map((item) => ({ trade: item.trade, months: String(item.months), note: item.note }))
}

export function parseWarrantyItems(drafts: WarrantyItemDraft[]): { items: WarrantyItemInput[] } | { error: string } {
  const items: WarrantyItemInput[] = []
  const seen = new Set<string>()
  for (const draft of drafts) {
    const trade = draft.trade.trim()
    const note = draft.note.trim()
    if (!trade && !draft.months.trim() && !note) {
      continue
    }
    if (!trade) {
      return { error: '分項保固請填工種' }
    }
    const months = parseWholeNumber(draft.months)
    if (months === null || months < 1 || months > 120) {
      return { error: `「${trade}」的保固月數請填 1 到 120 的整數` }
    }
    if (seen.has(trade)) {
      return { error: `分項保固的「${trade}」重複了` }
    }
    seen.add(trade)
    items.push({ trade, months, note })
  }
  return { items }
}

type WorkLine = { trade: string; amount: number }

type WorkedOn = { schedule: { trade: string }[]; quote?: { items: WorkLine[] } | null; changeOrders: { status: string; items: WorkLine[] }[] }

export function workedTrades({ schedule, quote, changeOrders }: WorkedOn): string[] {
  const added = changeOrders.filter(({ status }) => status === 'approved').flatMap(({ items }) => items)
  return [...(quote?.items ?? []), ...added].filter(({ amount }) => amount > 0).map(({ trade }) => trade).concat(schedule.map(({ trade }) => trade))
}

export function longestWarranty<T extends Warranty>(warranties: T[]): T {
  return warranties.reduce((longest, warranty) => (warranty.daysLeft > longest.daysLeft ? warranty : longest))
}
