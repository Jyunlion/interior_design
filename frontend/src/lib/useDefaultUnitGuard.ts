import { useState } from 'react'
import { api } from '../api/client.ts'
import type { CatalogItem } from '../api/types.ts'
import { defaultUnitCandidates, defaultUnitListLimit, defaultUnitMatches } from './defaultUnit.ts'
import type { DraftItem } from './items.ts'

async function loadCatalog(query: string): Promise<CatalogItem[]> {
  try {
    const found = await api.listCatalog(query)
    return Array.isArray(found) ? found : []
  } catch {
    return []
  }
}

async function catalogFor(names: string[]): Promise<CatalogItem[]> {
  const lists = await Promise.all(['', ...names.slice(0, defaultUnitListLimit)].map(loadCatalog))
  const merged = new Map<number, CatalogItem>()
  for (const item of lists.flat()) {
    if (!merged.has(item.id)) {
      merged.set(item.id, item)
    }
  }
  return [...merged.values()]
}

export function useDefaultUnitGuard() {
  const [catalog, setCatalog] = useState<CatalogItem[] | null>(null)
  const [checking, setChecking] = useState(false)

  async function guard(drafts: DraftItem[], proceed: () => void) {
    const names = defaultUnitCandidates(drafts)
    if (names.length === 0) {
      setCatalog(null)
      proceed()
      return
    }
    if (checking) {
      return
    }
    setChecking(true)
    const loaded = await catalogFor(names)
    setChecking(false)
    if (defaultUnitMatches(drafts, loaded).length > 0) {
      setCatalog(loaded)
      return
    }
    setCatalog(null)
    proceed()
  }

  return { catalog, checking, guard, close: () => setCatalog(null) }
}
