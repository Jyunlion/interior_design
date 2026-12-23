import { type RefObject, useCallback, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { isUnsaved, type Save, type UnsavedEdit } from './unsavedEdits.ts'

export type RowKey = number | string

type Kept = { at: RowKey; what: string; phase: 'saving' | 'saved' | 'undone' | 'failed'; undo: Save }

export type RowEditors = {
  isOpen: (row: RowKey) => boolean
  anyOpen: boolean
  isUnsaved: (row: RowKey) => boolean
  open: (row: RowKey) => void
  close: (row: RowKey) => void
  toggle: (row: RowKey) => void
  kept: Kept | null
  undo: () => Promise<void>
  hold: (row: RowKey, edit: RefObject<UnsavedEdit>) => () => void
  place: (row: RowKey, element: HTMLElement | null) => void
}

function named(edits: UnsavedEdit[]): string {
  return edits.map(({ what }) => `「${what}」`).join('、')
}

async function everyOne(actions: (Save | undefined)[]): Promise<boolean> {
  for (const action of actions) {
    if (!(await action?.())) {
      return false
    }
  }
  return true
}

export function useRowEditors(first?: RowKey): RowEditors {
  const [rows, setRows] = useState<RowKey[]>(first ? [first] : [])
  const [unsaved, setUnsaved] = useState<RowKey[]>([])
  const [kept, setKept] = useState<Kept | null>(null)
  const edits = useRef(new Map<RowKey, Set<RefObject<UnsavedEdit>>>())
  const places = useRef(new Map<RowKey, HTMLElement>())
  const latest = useRef<RowKey | undefined>(first)

  const close = useCallback((row: RowKey) => {
    const staying = latest.current === undefined || latest.current === row ? undefined : places.current.get(latest.current)
    const before = staying?.getBoundingClientRect().top ?? 0
    flushSync(() => {
      setRows((current) => current.filter((other) => other !== row))
      setUnsaved((current) => current.filter((other) => other !== row))
    })
    const moved = staying?.isConnected ? staying.getBoundingClientRect().top - before : 0
    if (moved !== 0) {
      window.scrollBy({ top: moved, behavior: 'instant' })
    }
  }, [])

  const settle = useCallback(
    async (leaving: RowKey[], at: RowKey) => {
      const saving: { row: RowKey; dirty: UnsavedEdit[] }[] = []
      const staying: RowKey[] = []
      for (const row of leaving) {
        const dirty = [...(edits.current.get(row) ?? [])].map(({ current }) => current).filter(isUnsaved)
        if (dirty.length === 0) {
          close(row)
        } else if (dirty.every(({ save, undo, element }) => save && undo && !element.current?.matches(':invalid'))) {
          saving.push({ row, dirty })
        } else {
          staying.push(row)
        }
      }
      setUnsaved((current) => [...new Set([...current, ...staying])])
      const saved: UnsavedEdit[] = []
      for (const { row, dirty } of saving) {
        const undo = () => everyOne(saved.map((edit) => edit.undo))
        setKept({ at, what: named([...saved, ...dirty]), phase: 'saving', undo })
        if (await everyOne(dirty.map(({ save }) => save))) {
          saved.push(...dirty)
          close(row)
        } else {
          setUnsaved((current) => [...new Set([...current, row])])
        }
        setKept(saved.length > 0 ? { at, what: named(saved), phase: 'saved', undo } : null)
      }
    },
    [close],
  )

  const open = useCallback(
    (row: RowKey) => {
      latest.current = row
      flushSync(() => {
        setKept(null)
        setRows((current) => (current.includes(row) ? current : [...current, row]))
      })
      void settle(
        rows.filter((other) => other !== row),
        row,
      )
    },
    [rows, settle],
  )

  const undo = useCallback(async () => {
    if (kept) {
      setKept({ ...kept, phase: 'saving' })
      setKept({ ...kept, phase: (await kept.undo()) ? 'undone' : 'failed' })
    }
  }, [kept])

  const hold = useCallback((row: RowKey, edit: RefObject<UnsavedEdit>) => {
    const own = edits.current.get(row) ?? new Set()
    edits.current.set(row, own.add(edit))
    return () => {
      own.delete(edit)
    }
  }, [])

  const place = useCallback((row: RowKey, element: HTMLElement | null) => {
    if (element) {
      places.current.set(row, element)
    } else {
      places.current.delete(row)
    }
  }, [])

  return {
    isOpen: (row) => rows.includes(row),
    anyOpen: rows.length > 0,
    isUnsaved: (row) => unsaved.includes(row),
    open,
    close,
    toggle: (row) => {
      if (rows.includes(row)) {
        setKept(null)
        void settle([row], row)
      } else {
        open(row)
      }
    },
    kept,
    undo,
    hold,
    place,
  }
}
