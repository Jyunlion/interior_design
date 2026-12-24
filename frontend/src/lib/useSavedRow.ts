import { useEffect, useState } from 'react'
import { revealWhenSettled } from './reveal.ts'

type Saved = { id: number; text: string }

export function useSavedRow(prefix: string, listedIds: number[]) {
  const [saved, setSaved] = useState<Saved | null>(null)
  const listed = saved !== null && listedIds.includes(saved.id)
  const anchorOf = (id: number) => `${prefix}-${id}`

  useEffect(() => {
    const row = saved && listed ? document.getElementById(`${prefix}-${saved.id}`) : null
    return row ? revealWhenSettled(row) : undefined
  }, [saved, listed, prefix])

  return {
    anchorOf,
    textOf: (id: number) => (saved?.id === id ? saved.text : ''),
    mark: (id: number, text: string) => setSaved({ id, text }),
  }
}
