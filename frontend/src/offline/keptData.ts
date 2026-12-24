import { useSyncExternalStore } from 'react'

export const kept = { answers: new Map<string, { at: string; data: unknown }>(), since: '', visit: 0, missed: false, check: () => Promise.resolve() }

const listeners = new Set<() => void>()

export function tellKept(): void {
  kept.since = [...kept.answers.values()].map(({ at }) => at).sort()[0] ?? ''
  listeners.forEach((listener) => listener())
}

export function leaveKept(): void {
  kept.missed = false
  kept.answers.clear()
  tellKept()
}

export function useKept<K extends 'since' | 'visit'>(part: K): (typeof kept)[K] {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => kept[part],
  )
}
