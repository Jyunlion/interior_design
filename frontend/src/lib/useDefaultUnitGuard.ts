import { useState } from 'react'
import type { CatalogItem } from '../api/types.ts'
import { defaultUnitCandidates, defaultUnitListLimit, defaultUnitMatches } from './defaultUnit.ts'
import type { DraftItem } from './items.ts'
import { loadWithin } from './loadWithin.ts'
import { catalogApi } from '../api/catalog.ts'

async function loadCatalog(query: string): Promise<CatalogItem[]> {
  const found = await catalogApi.listCatalog(query)
  return Array.isArray(found) ? found : []
}

export async function catalogFor(names: string[]): Promise<CatalogItem[]> {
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
  const [failed, setFailed] = useState(false)

  async function guard(drafts: DraftItem[], proceed: () => void) {
    const names = defaultUnitCandidates(drafts)
    setFailed(false)
    if (names.length === 0) {
      setCatalog(null)
      proceed()
      return
    }
    if (checking) {
      return
    }
    setChecking(true)
    const loaded = await loadWithin(() => catalogFor(names)).catch(() => null)
    setChecking(false)
    if (!loaded) {
      setCatalog(null)
      setFailed(true)
      return
    }
    if (defaultUnitMatches(drafts, loaded).length > 0) {
      setCatalog(loaded)
      return
    }
    setCatalog(null)
    proceed()
  }

  function close() {
    setCatalog(null)
    setFailed(false)
  }

  return { catalog, checking, failed, guard, close }
}
