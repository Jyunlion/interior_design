import { useState } from 'react'
import type { ClientItemSpec } from '../api/types.ts'
import { readSide, sideLabels, sizeDraft, sizeSides, toSpec, type SizeDraft, type SizeSide } from '../lib/itemSizes.ts'
import { useSizeQuestions } from './useSizeQuestions.ts'

export type SizeForm = Omit<ReturnType<typeof useSizeQuestions<SizeSide>>, 'settled' | 'doubtOf'> & {
  draft: SizeDraft
  change: (change: Partial<SizeDraft>) => void
  finish: () => ClientItemSpec | null
}

export function useSizeDraft(name: string, saved: ClientItemSpec): SizeForm {
  const [draft, setDraft] = useState(() => sizeDraft(saved))
  const { settled, ...form } = useSizeQuestions(
    sizeSides.map((side) => ({ key: side, label: sideLabels[side], typed: draft[side], reading: readSide(name, side, draft[side]) })),
    sizeDraft(saved),
  )
  return {
    ...form,
    draft,
    change: (change) => setDraft((current) => ({ ...current, ...change })),
    finish: () => (settled() ? toSpec(name, draft) : null),
  }
}
