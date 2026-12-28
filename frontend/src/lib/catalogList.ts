import type { CatalogItem } from '../api/types.ts'
import { halfWidth } from './format.ts'
import { siteStage } from './items.ts'
import { sameNameFirst } from './sameNameFirst.ts'
import { tradeKey } from './tradeKey.ts'

export type CatalogGroup = { key: string; trade: string; items: CatalogItem[] }

const noTrade = '沒填工種'

const searchable = (text: string) => halfWidth(text).toLowerCase()

export function searchCatalog(items: CatalogItem[], query: string): CatalogItem[] {
  const words = searchable(query).split(/\s+/).filter(Boolean)
  const found = items.filter(({ trade, name, brandModel }) => {
    const text = searchable([trade, name, brandModel].join(' '))
    return words.every((word) => text.includes(word))
  })
  return sameNameFirst(found, query)
}

export function recentlyUsed(items: CatalogItem[], count: number): CatalogItem[] {
  return items
    .filter((item) => item.lastUsedAt)
    .sort((a, b) => Date.parse(b.lastUsedAt ?? '') - Date.parse(a.lastUsedAt ?? ''))
    .slice(0, count)
}

export function catalogGroupKey({ trade }: Pick<CatalogItem, 'trade'>): string {
  return tradeKey(trade)
}

export function catalogGroups(items: CatalogItem[]): CatalogGroup[] {
  const groups = new Map<string, CatalogGroup>()
  for (const item of items) {
    const key = catalogGroupKey(item)
    const group = groups.get(key)
    if (group) {
      group.items.push(item)
    } else {
      groups.set(key, { key, trade: item.trade.trim() || noTrade, items: [item] })
    }
  }
  const stage = ({ key }: CatalogGroup) => (key === '' ? Infinity : siteStage(key))
  return [...groups.values()].sort((a, b) => (stage(a) === stage(b) ? 0 : stage(a) - stage(b)))
}

export function catalogRowId(place: string, id: number): string {
  return `catalog-${place}-${id}`
}
