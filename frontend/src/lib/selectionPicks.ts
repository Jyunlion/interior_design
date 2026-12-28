import type { Selection } from '../api/types.ts'
import { placeKey } from './selections.ts'

const prefix = 'picks-'

export function picksPlace(ids: number[]): string {
  return `${prefix}${ids.join('.')}`
}

export function pickedPlaces(selections: Selection[], hash: string): Set<string> {
  const ids = hash.startsWith(`#${prefix}`) ? hash.slice(prefix.length + 1).split('.').map(Number) : []
  return new Set(selections.filter(({ id }) => ids.includes(id)).map(placeKey))
}

export function onlyPicked(selections: Selection[], places: Set<string>): Selection[] {
  return places.size > 0 ? selections.filter((selection) => places.has(placeKey(selection))) : selections
}
