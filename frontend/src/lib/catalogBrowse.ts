import type { CatalogItem } from '../api/types.ts'
import { foldText } from './clientList.ts'
import { sameNameFirst } from './sameNameFirst.ts'

export const catalogListLimit = 200
const recentLimit = 6

export function searchCatalog(catalog: CatalogItem[], query: string): CatalogItem[] {
  const wanted = foldText(query)
  return sameNameFirst(
    catalog.filter(({ trade, name, brandModel }) => [trade, name, brandModel].some((text) => foldText(text).includes(wanted))),
    query,
  )
}

export function recentAndUsual(catalog: CatalogItem[]): { recent: CatalogItem[]; usual: CatalogItem[] } {
  const recent = catalog
    .filter(({ lastUsedAt }) => lastUsedAt)
    .sort((a, b) => (b.lastUsedAt ?? '').localeCompare(a.lastUsedAt ?? ''))
    .slice(0, recentLimit)
  return { recent, usual: catalog.filter((item) => !recent.includes(item)) }
}
