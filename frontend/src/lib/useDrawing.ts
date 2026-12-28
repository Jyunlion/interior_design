import { useState } from 'react'
import type { Drawing } from './photoDimensions.ts'

type History = { past: Drawing[]; now: Drawing; step: string }

export function useDrawing(opened: Drawing, onChange: (drawing: Drawing) => void) {
  const [{ past, now, step }, setHistory] = useState<History>({ past: [], now: opened, step: '' })

  function change(next: Drawing, typing = '') {
    setHistory({ past: typing !== '' && typing === step ? past : [...past, now], now: next, step: typing })
    onChange(next)
  }

  function undo() {
    const before = past.at(-1)
    if (before) {
      setHistory({ past: past.slice(0, -1), now: before, step: '' })
      onChange(before)
    }
  }

  return { drawing: now, change, undo: past.length > 0 ? undo : undefined }
}
