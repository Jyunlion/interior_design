import { useRef, useState } from 'react'
import type { PaperAction } from './PaperEdit.tsx'

export function usePickedPart<Part extends string>() {
  const [part, setPart] = useState<Part | null>(null)
  const opener = useRef<HTMLElement | null>(null)
  const open = (next: Part, from: HTMLElement) => {
    opener.current = from
    setPart(next)
  }
  const pick = (next: Part): PaperAction => ({ onPick: (from) => open(next, from) })
  return { part, opener, open, pick, close: () => setPart(null) }
}
