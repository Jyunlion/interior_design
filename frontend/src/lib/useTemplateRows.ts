import { useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { focusRegion } from './focus.ts'
import { revealField, revealPanel } from './reveal.ts'
import { useRowEditors } from './useRowEditors.ts'

type Templates = { templates: { key: number }[] | null; newKey: () => number; remove: (key: number) => Promise<void> }

export function useTemplateRows({ templates, newKey, remove }: Templates) {
  const rows = useRowEditors()
  const [adding, setAdding] = useState<number | null>(null)
  const [saved, setSaved] = useState<number | null>(null)
  const list = useRef<HTMLUListElement>(null)

  const rowOf = (key: number) => list.current?.querySelector<HTMLElement>(`[data-template="${key}"]`)

  return {
    rows,
    list,
    saved,
    newRow: adding !== null && rows.isOpen(adding) && !templates?.some(({ key }) => key === adding) ? adding : null,
    startAdding() {
      const key = newKey()
      setSaved(null)
      setAdding(key)
      rows.open(key)
      revealField(rowOf(key)?.querySelector<HTMLElement>('input'))
    },
    toggle(key: number) {
      setSaved(null)
      rows.toggle(key)
    },
    finish(key: number) {
      flushSync(() => {
        rows.close(key)
        setSaved(key)
      })
      const row = rowOf(key)
      revealPanel(row ?? null)
      row?.querySelector('button')?.focus({ preventScroll: true })
    },
    async removeRow(key: number) {
      await remove(key)
      rows.close(key)
      focusRegion(list.current)
    },
  }
}
