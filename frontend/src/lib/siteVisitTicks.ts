import { clear } from './localDrafts.ts'
import { isFields, load, store } from './deviceStore.ts'

export type Ticks = Record<string, boolean>

type Kept = { day: string; ticks: Ticks }

const keyPrefix = 'siteVisitTicks:'

const keyOf = (caseId: number) => keyPrefix + caseId

export const todoKey = (todoId: number) => `todo:${todoId}`

const isTodo = (key: string) => key.startsWith('todo:')

export function loadTicks(caseId: number, day: string): Ticks {
  const kept = load<Kept>(keyOf(caseId), (value) => typeof value.day === 'string' && isFields(value.ticks) && Object.values(value.ticks).every((tick) => typeof tick === 'boolean'))
  if (!kept) {
    return {}
  }
  return kept.day === day ? kept.ticks : Object.fromEntries(Object.entries(kept.ticks).filter(([key]) => isTodo(key)))
}

export function saveTicks(caseId: number, day: string, ticks: Ticks): void {
  if (Object.keys(ticks).length === 0) {
    clear(keyOf(caseId))
    return
  }
  store(keyOf(caseId), { day, ticks } satisfies Kept)
}

export function withoutTick(ticks: Ticks, key: string): Ticks {
  return Object.fromEntries(Object.entries(ticks).filter(([other]) => other !== key))
}

export function casesTickedOn(day: string): number[] {
  const caseIds: number[] = []
  try {
    for (let index = 0; index < localStorage.length; index++) {
      const key = localStorage.key(index)
      if (key?.startsWith(keyPrefix)) {
        caseIds.push(Number(key.slice(keyPrefix.length)))
      }
    }
  } catch {
    return []
  }
  return caseIds.filter((caseId) => Object.values(loadTicks(caseId, day)).some(Boolean)).sort((a, b) => a - b)
}
