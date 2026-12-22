import type { CatalogItem } from '../api/types.ts'

export const suggestionMinLength = 2
export const suggestionLimit = 5

export function normalizedName(text: string): string {
  return text.replace(/\s+/g, '').toLowerCase()
}

function matchRank(name: string, query: string): number {
  if (name === query) {
    return 0
  }
  if (name.startsWith(query)) {
    return 1
  }
  if (name.includes(query)) {
    return 2
  }
  if (name.length >= suggestionMinLength && query.includes(name)) {
    return 3
  }
  return -1
}

export function suggestionQuery(typed: string): string {
  const query = normalizedName(typed)
  return query.length < suggestionMinLength ? '' : query
}

export function catalogSuggestions(catalog: CatalogItem[], typed: string, trade: string): CatalogItem[] {
  const query = suggestionQuery(typed)
  if (!query) {
    return []
  }
  const currentTrade = trade.trim()
  return catalog
    .map((item, order) => ({ item, order, rank: matchRank(normalizedName(item.name), query) }))
    .filter((entry) => entry.rank >= 0)
    .sort((a, b) => {
      const tradeA = currentTrade !== '' && a.item.trade.trim() === currentTrade ? 0 : 1
      const tradeB = currentTrade !== '' && b.item.trade.trim() === currentTrade ? 0 : 1
      return tradeA - tradeB || a.rank - b.rank || a.order - b.order
    })
    .slice(0, suggestionLimit)
    .map((entry) => entry.item)
}
