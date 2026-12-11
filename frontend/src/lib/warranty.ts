import type { Case, Warranty, WarrantyItemInput } from '../api/types.ts'
import { clientGreeting } from './clientMessages.ts'

export function warrantyVisitMessage(caseData: Pick<Case, 'name' | 'clientName'>, warranty: Warranty): string {
  const greeting = clientGreeting(caseData)
  return `${greeting}，「${caseData.name}」的保固將在 ${warranty.endsOn.replaceAll('-', '/')} 到期。想跟您約個時間回訪，看看有沒有需要保固維修的地方，請回覆您方便的日期與時段，謝謝！`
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
    const months = Number(draft.months)
    if (!Number.isInteger(months) || months < 1 || months > 120) {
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

export function longestWarranty<T extends Warranty>(warranties: T[]): T {
  return warranties.reduce((longest, warranty) => (warranty.daysLeft > longest.daysLeft ? warranty : longest))
}
