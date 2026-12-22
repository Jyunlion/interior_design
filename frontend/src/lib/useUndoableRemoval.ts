import { useState } from 'react'

export type UndoableRemoval<T> = {
  removedLabel: string
  remove: (item: T, label: string) => void
  undo: () => void
}

export function useUndoableRemoval<T>(items: T[], onChange: (items: T[]) => void): UndoableRemoval<T> {
  const [removed, setRemoved] = useState<{ item: T; index: number; label: string } | null>(null)

  function remove(item: T, label: string) {
    setRemoved({ item, index: items.indexOf(item), label })
    onChange(items.filter((other) => other !== item))
  }

  function undo() {
    if (removed) {
      onChange(items.toSpliced(removed.index, 0, removed.item))
      setRemoved(null)
    }
  }

  return { removedLabel: removed?.label ?? '', remove, undo }
}
