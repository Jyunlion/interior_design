import type { CatalogItem } from '../api/types.ts'
import { catalogSuggestions, suggestionQuery } from './catalogSuggestions.ts'
import { fromCatalog, type DraftItem } from './items.ts'
import { startingQuantity, type QuantityScope } from './startingQuantity.ts'

export const defaultUnit = '式'
export const defaultUnitListLimit = 5

export type DefaultUnitMatch = { item: DraftItem; match: CatalogItem }

function onDefaultUnit(item: DraftItem): boolean {
  return item.unit.trim() === defaultUnit && suggestionQuery(item.name) !== ''
}

export function defaultUnitCandidates(drafts: DraftItem[]): string[] {
  return [...new Set(drafts.filter(onDefaultUnit).map((item) => item.name.trim()))]
}

export function defaultUnitMatches(drafts: DraftItem[], catalog: CatalogItem[]): DefaultUnitMatch[] {
  return drafts.flatMap((item) => {
    if (!onDefaultUnit(item)) {
      return []
    }
    const best = catalogSuggestions(catalog, item.name, item.trade)[0]
    return best && best.unit.trim() !== defaultUnit ? [{ item, match: best }] : []
  })
}

export function applyCatalogMatch(item: DraftItem, match: CatalogItem, scope: Omit<QuantityScope, 'space'>): DraftItem {
  const filled = fromCatalog(match, startingQuantity(match, { ...scope, space: item.space }))
  const keepQuantity = item.quantity.trim() !== '' && item.quantity.trim() !== '1'
  return {
    ...item,
    trade: item.trade.trim() ? item.trade : filled.trade,
    unit: filled.unit,
    quantity: keepQuantity ? item.quantity : filled.quantity,
    unitPrice: filled.unitPrice || item.unitPrice,
    brandModel: filled.brandModel.trim() ? filled.brandModel : item.brandModel,
    unitCost: filled.unitCost || item.unitCost,
  }
}
