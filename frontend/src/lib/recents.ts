import type { Case } from '../api/types.ts'
import { isFields, load, store } from './localDrafts.ts'
import { recentsKey } from './sessionHint.ts'

export type RecentCase = Pick<Case, 'id' | 'name' | 'clientName'>

export type Recents = { searches: string[]; cases: RecentCase[] }

const mostKept = 5

export function loadRecents(): Recents {
  const kept = load<Recents>(
    recentsKey,
    ({ searches, cases }) => Array.isArray(searches) && searches.every((query) => typeof query === 'string') && Array.isArray(cases) && cases.every((one) => isFields(one) && typeof one.id === 'number' && typeof one.name === 'string' && typeof one.clientName === 'string'),
  )
  return kept ?? { searches: [], cases: [] }
}

export function rememberSearch(query: string): void {
  const { searches, cases } = loadRecents()
  store(recentsKey, { searches: [query, ...searches.filter((kept) => kept !== query)].slice(0, mostKept), cases })
}

export function rememberCase({ id, name, clientName }: RecentCase): void {
  const { searches, cases } = loadRecents()
  store(recentsKey, { searches, cases: [{ id, name, clientName }, ...cases.filter((kept) => kept.id !== id)].slice(0, mostKept) })
}

export function forgetCase(id: number): void {
  const { searches, cases } = loadRecents()
  store(recentsKey, { searches, cases: cases.filter((kept) => kept.id !== id) })
}
