import { useEffect, useRef, useState } from 'react'
import type { ClientItemSpec } from '../api/types.ts'
import { readSide, sizeDraft, sizeSides, toSpec, type SideReading, type SizeDraft, type SizeSide } from '../lib/itemSizes.ts'

const settleAfterTapMs = 250

export type SizeQuestion = { side: SizeSide; typed: string; reading: SideReading }

export type SizeForm = {
  draft: SizeDraft
  questions: SizeQuestion[]
  change: (change: Partial<SizeDraft>) => void
  leave: (side: SizeSide) => void
  accept: (side: SizeSide) => void
  fieldRef: (side: SizeSide) => (input: HTMLInputElement | null) => void
  finish: () => ClientItemSpec | null
}

export function useSizeDraft(name: string, saved: ClientItemSpec): SizeForm {
  const [draft, setDraft] = useState(() => sizeDraft(saved))
  const [left, setLeft] = useState<SizeSide[]>([])
  const [accepted, setAccepted] = useState<Partial<Record<SizeSide, string>>>(() => sizeDraft(saved))
  const inputs = useRef<Partial<Record<SizeSide, HTMLInputElement | null>>>({})

  const settling = useRef<number[]>([])

  useEffect(() => {
    const timers = settling.current
    return () => timers.forEach((timer) => window.clearTimeout(timer))
  }, [])

  const open = sizeSides
    .map((side) => ({ side, typed: draft[side], reading: readSide(name, side, draft[side]) }))
    .filter(({ side, typed, reading }) => reading.doubt && (reading.unusable || accepted[side] !== typed))

  return {
    draft,
    questions: open.filter(({ side }) => left.includes(side)),
    change: (change) => setDraft((current) => ({ ...current, ...change })),
    leave: (side) => {
      settling.current.push(window.setTimeout(() => setLeft((sides) => (sides.includes(side) ? sides : [...sides, side])), settleAfterTapMs))
    },
    accept: (side) => setAccepted((current) => ({ ...current, [side]: draft[side] })),
    fieldRef: (side) => (input) => {
      inputs.current[side] = input
    },
    finish: () => {
      if (open.length === 0) {
        return toSpec(name, draft)
      }
      setLeft(sizeSides)
      inputs.current[open[0].side]?.focus()
      return null
    },
  }
}
