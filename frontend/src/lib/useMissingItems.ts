import { useEffect, useRef, useState } from 'react'
import { api, errorMessage } from '../api/client.ts'
import type { QuoteUsualItems } from '../api/types.ts'
import type { DraftItem } from './items.ts'
import { missingItems, missingTitle, relevantLessons, splitDetails, splitUnneeded, type MissingItem } from './missingItems.ts'
import { revealHeading } from './reveal.ts'

export function useMissingItems(quoteId: number, drafts: DraftItem[]) {
  const [usual, setUsual] = useState<QuoteUsualItems | null>(null)
  const [error, setError] = useState('')
  const [seen, setSeen] = useState(false)
  const box = useRef<HTMLDetailsElement>(null)

  useEffect(() => {
    if (quoteId === 0) {
      return
    }
    let active = true
    api
      .quoteUsualItems(quoteId)
      .then((loaded) => active && Array.isArray(loaded.trades) && setUsual(loaded))
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [quoteId])

  const { needed, skipped } = splitUnneeded(usual ? missingItems(usual, drafts) : [], usual?.unneeded ?? [])

  const groups = splitDetails(needed)
  const lessons = relevantLessons(usual, drafts)

  function setKeys(change: (keys: string[]) => string[]) {
    setUsual((current) => current && { ...current, unneeded: change(current.unneeded) })
  }

  function add(keys: string[]) {
    setKeys((current) => [...current.filter((key) => !keys.includes(key)), ...keys])
  }

  function drop(keys: string[]) {
    setKeys((current) => current.filter((key) => !keys.includes(key)))
  }

  async function mark({ keys }: Pick<MissingItem, 'keys'>, unneeded: boolean) {
    const [apply, undo] = unneeded ? [add, drop] : [drop, add]
    apply(keys)
    setError('')
    try {
      await api.markQuoteItemsUnneeded(quoteId, { keys, unneeded })
    } catch (failure) {
      undo(keys)
      setError(errorMessage(failure))
    }
  }

  function open() {
    box.current?.setAttribute('open', '')
    revealHeading(box.current?.querySelector('summary'))
    setSeen(true)
  }

  return { usual, needed, ...groups, lessons, title: missingTitle(groups, lessons), skipped, error, seen, box, open, mark, onSeen: () => setSeen(true) }
}

export type MissingItemsState = ReturnType<typeof useMissingItems>
