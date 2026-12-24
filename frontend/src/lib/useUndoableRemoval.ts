import { useState } from 'react'

export type OfferedUndo = {
  removedLabel: string
  removals: number
  undo: () => void
  done?: string
}

export type UndoableRemoval<T> = OfferedUndo & {
  remove: (item: T, label: string) => void
  forget: () => void
}

type Removed<T> = { item: T; index: number; label: string }

export function useUndoableUpdate<T>(items: T[], update: (change: (items: T[]) => T[]) => void): UndoableRemoval<T> {
  const [removed, setRemoved] = useState<Removed<T> | null>(null)
  const [removals, setRemovals] = useState(0)

  function remove(item: T, label: string) {
    setRemoved({ item, index: items.indexOf(item), label })
    setRemovals((count) => count + 1)
    update((current) => current.filter((other) => other !== item))
  }

  function undo() {
    if (removed) {
      update((current) => (current.includes(removed.item) ? current : current.toSpliced(removed.index, 0, removed.item)))
      setRemoved(null)
    }
  }

  return { removedLabel: removed?.label ?? '', removals, remove, undo, forget: () => setRemoved(null) }
}

export function useUndoableRemoval<T>(items: T[], onChange: (items: T[]) => void): UndoableRemoval<T> {
  return useUndoableUpdate(items, (change) => onChange(change(items)))
}
