import type { CatalogItem, LineItem } from '../api/types.ts'
import { formatQuantity, lineAmount, parseMoney, parseQuantity } from './format.ts'

export type DraftItem = {
  key: string
  trade: string
  name: string
  unit: string
  quantity: string
  unitPrice: string
  brandModel: string
  note: string
  deduction: boolean
}

let nextKey = 0

function newKey(): string {
  nextKey += 1
  return `item-${nextKey}`
}

export function toDraftItems(items: LineItem[]): DraftItem[] {
  return items.map((item) => ({
    key: newKey(),
    trade: item.trade,
    name: item.name,
    unit: item.unit,
    quantity: formatQuantity(Math.abs(item.quantityMilli)),
    unitPrice: String(item.unitPrice),
    brandModel: item.brandModel,
    note: item.note,
    deduction: item.quantityMilli < 0,
  }))
}

export function blankItem(trade = ''): DraftItem {
  return { key: newKey(), trade, name: '', unit: '式', quantity: '1', unitPrice: '', brandModel: '', note: '', deduction: false }
}

export function fromCatalog(item: CatalogItem): DraftItem {
  return {
    key: newKey(),
    trade: item.trade,
    name: item.name,
    unit: item.unit,
    quantity: '1',
    unitPrice: String(item.unitPrice),
    brandModel: item.brandModel,
    note: '',
    deduction: false,
  }
}

export type ConversionResult = { items: LineItem[]; error: string }

export function toLineItems(drafts: DraftItem[]): ConversionResult {
  const items: LineItem[] = []
  for (const [index, draft] of drafts.entries()) {
    const quantity = parseQuantity(draft.quantity)
    const unitPrice = parseMoney(draft.unitPrice)
    const label = `第 ${index + 1} 項`
    if (!draft.name.trim() || !draft.unit.trim()) {
      return { items: [], error: `${label}：請填寫名稱與單位` }
    }
    if (quantity === null || quantity <= 0) {
      return { items: [], error: `${label}：數量要大於 0，最多三位小數` }
    }
    if (unitPrice === null || unitPrice < 0) {
      return { items: [], error: `${label}：單價要是整數元` }
    }
    items.push({
      trade: draft.trade.trim(),
      name: draft.name.trim(),
      unit: draft.unit.trim(),
      quantityMilli: draft.deduction ? -quantity : quantity,
      unitPrice,
      brandModel: draft.brandModel.trim(),
      note: draft.note.trim(),
    })
  }
  return { items, error: '' }
}

export function draftAmount(draft: DraftItem): number {
  const quantity = parseQuantity(draft.quantity) ?? 0
  const unitPrice = parseMoney(draft.unitPrice) ?? 0
  return lineAmount(draft.deduction ? -quantity : quantity, unitPrice)
}


export function duplicateItem(item: DraftItem): DraftItem {
  return { ...item, key: newKey() }
}
