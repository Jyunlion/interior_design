import type { CatalogInput, CatalogItem } from '../api/types.ts'
import { sameNameFirst } from './sameNameFirst.ts'
import { catalogGroupKey, catalogGroups, recentlyUsed, searchCatalog } from './catalogList.ts'
import { parseMoney } from './format.ts'
import { tidyMoney } from './itemGrid.ts'

export type CatalogField = 'trade' | 'name' | 'brandModel' | 'unit' | 'unitCost' | 'unitPrice'

export type CatalogDraft = Record<CatalogField, string>

export type CatalogView = 'all' | 'recent' | 'unpriced' | { trade: string }

export const catalogFieldNames: Record<CatalogField, string> = {
  trade: '工種',
  name: '項目',
  brandModel: '品牌型號',
  unit: '單位',
  unitCost: '成本單價',
  unitPrice: '單價',
}

export function catalogFields({ trade, cost }: { trade: boolean; cost: boolean }): CatalogField[] {
  return [...(trade ? (['trade'] as const) : []), 'name', 'brandModel', 'unit', ...(cost ? (['unitCost'] as const) : []), 'unitPrice']
}

export function catalogDraftOf({ trade, name, brandModel, unit, unitCost, unitPrice }: CatalogInput): CatalogDraft {
  return { trade, name, brandModel, unit, unitCost: unitCost > 0 ? String(unitCost) : '', unitPrice: unitPrice > 0 ? String(unitPrice) : '' }
}

export type CatalogProblem = { field: CatalogField; text: string }

function amountOf(text: string): number | null {
  const amount = text.trim() === '' ? 0 : parseMoney(tidyMoney(text))
  return amount !== null && amount >= 0 ? amount : null
}

export function readCatalogDraft(draft: CatalogDraft): { input: CatalogInput } | { problem: CatalogProblem } {
  const unitPrice = amountOf(draft.unitPrice)
  const unitCost = amountOf(draft.unitCost)
  if (draft.name.trim() === '') {
    return { problem: { field: 'name', text: '請填項目名稱' } }
  }
  if (draft.unit.trim() === '') {
    return { problem: { field: 'unit', text: '請填單位' } }
  }
  if (unitCost === null) {
    return { problem: { field: 'unitCost', text: '成本單價請填 0 以上的整數金額' } }
  }
  if (unitPrice === null) {
    return { problem: { field: 'unitPrice', text: '單價請填 0 以上的整數金額' } }
  }
  return { input: { trade: draft.trade.trim(), name: draft.name.trim(), brandModel: draft.brandModel.trim(), unit: draft.unit.trim(), unitCost, unitPrice } }
}

const recentOnDesk = 40

function inView(view: CatalogView, item: CatalogItem): boolean {
  return typeof view === 'object' ? catalogGroupKey(item) === view.trade : view !== 'unpriced' || item.unitPrice === 0
}

export function catalogRows(items: CatalogItem[], view: CatalogView, query: string, unsaved: number[] = []): CatalogItem[] {
  const found = searchCatalog(items, query).filter((item) => inView(view, item))
  const listed = view === 'recent' ? recentlyUsed(found, recentOnDesk) : sameNameFirst(catalogGroups(found).flatMap((group) => group.items), query)
  const kept = items.filter((item) => unsaved.includes(item.id) && !listed.includes(item))
  return [...kept, ...listed]
}

export const sameView = (one: CatalogView, other: CatalogView) => (typeof one === 'object' && typeof other === 'object' ? one.trade === other.trade : one === other)
