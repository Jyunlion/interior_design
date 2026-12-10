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

export const areaUnits = ['坪']

export function fromCatalog(item: CatalogItem, areaPing = 0): DraftItem {
  const useArea = areaPing > 0 && areaUnits.includes(item.unit.trim())
  return {
    key: newKey(),
    trade: item.trade,
    name: item.name,
    unit: item.unit,
    quantity: useArea ? formatQuantity(Math.round(areaPing * 1000)) : '1',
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

export type TradeGroup<T extends { trade: string; amount: number }> = { trade: string; items: T[]; subtotal: number }

export function groupByTrade<T extends { trade: string; amount: number }>(items: T[]): TradeGroup<T>[] {
  const groups: TradeGroup<T>[] = []
  for (const item of items) {
    const trade = tradeKey(item.trade)
    let group = groups.find((g) => g.trade === trade)
    if (!group) {
      group = { trade, items: [], subtotal: 0 }
      groups.push(group)
    }
    group.items.push(item)
    group.subtotal += item.amount
  }
  return groups
}

const chineseNumerals = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十']

export function sectionNumber(index: number): string {
  const n = index + 1
  if (n <= 10) {
    return chineseNumerals[n - 1]
  }
  if (n < 20) {
    return `十${chineseNumerals[n - 11]}`
  }
  return n === 20 ? '二十' : String(n)
}

export function tradeHeading(trade: string): string {
  return trade.endsWith('工程') ? trade : `${trade}工程`
}

function tradeKey(trade: string): string {
  return trade.trim() || '其他'
}

export function orderByTrade<T extends { trade: string }>(items: T[]): T[] {
  const trades = [...new Set(items.map((item) => tradeKey(item.trade)))]
  return trades.flatMap((trade) => items.filter((item) => tradeKey(item.trade) === trade))
}

export function isOrderedByTrade<T extends { trade: string }>(items: T[]): boolean {
  return orderByTrade(items).every((item, index) => item === items[index])
}
