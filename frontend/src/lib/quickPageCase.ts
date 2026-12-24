import { useSyncExternalStore } from 'react'

export type QuickPageCase = { id: number; name: string }

let shown: QuickPageCase | undefined
const listeners = new Set<() => void>()

function show(pageCase: QuickPageCase | undefined) {
  shown = pageCase
  listeners.forEach((listener) => listener())
}

export function showQuickPageCase(pageCase: QuickPageCase): () => void {
  show(pageCase)
  return () => {
    if (shown === pageCase) {
      show(undefined)
    }
  }
}

export function onShown(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export const shownQuickPageCase = () => shown

export function useQuickPageCase(): QuickPageCase | undefined {
  return useSyncExternalStore(onShown, shownQuickPageCase)
}
