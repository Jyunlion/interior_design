import { useState } from 'react'
import { loadLocalQuoteNote, saveLocalQuoteNote, type LocalQuoteNote } from './localDrafts.ts'

export type QuoteNote = { text: string; change: (text: string) => void }

export function useQuoteNote(quoteId: number, suggested: string): QuoteNote {
  const [edits, setEdits] = useState<Record<number, LocalQuoteNote>>({})
  const edit = edits[quoteId] ?? loadLocalQuoteNote(quoteId)
  return {
    text: edit?.suggested === suggested ? edit.text : suggested,
    change: (text) => {
      const changed = { suggested, text }
      saveLocalQuoteNote(quoteId, changed)
      setEdits((current) => ({ ...current, [quoteId]: changed }))
    },
  }
}
