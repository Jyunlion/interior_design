import { useEffect, useMemo, useRef, useState } from 'react'
import type { LeftOutItem, QuoteUsualItems } from '../api/types.ts'
import type { DraftItem } from './items.ts'
import { forgottenItems, missingTitle, quotedWork, relevantLessons, splitDetails, splitUnneeded, type MissingItem, type QuotedWork } from './missingItems.ts'
import { revealHeading } from './reveal.ts'
import { quotesApi } from '../api/quotes.ts'
import { errorMessage } from '../api/request.ts'

const keysAtOnce = 20

export function useMissingItems(quoteId: number, drafts: DraftItem[], leftOut: LeftOutItem[]) {
  const [usual, setUsual] = useState<QuoteUsualItems | null>(null)
  const [error, setError] = useState('')
  const [seen, setSeen] = useState(false)
  const box = useRef<HTMLDetailsElement>(null)

  useEffect(() => {
    if (quoteId === 0) {
      return
    }
    let active = true
    quotesApi
      .quoteUsualItems(quoteId)
      .then((loaded) => active && Array.isArray(loaded.trades) && setUsual(loaded))
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [quoteId])

  const written = JSON.stringify([quotedWork(drafts), leftOut.map(({ trade, name, space }) => ({ trade, name, space, note: '', brandModel: '' }))])
  const { missing, lessons } = useMemo(() => {
    const [work, left] = JSON.parse(written) as QuotedWork[][]
    return { missing: usual ? forgottenItems(usual, work, left) : [], lessons: relevantLessons(usual, work) }
  }, [usual, written])
  const { needed, skipped } = splitUnneeded(missing, usual?.unneeded ?? [])

  const groups = splitDetails(needed)

  function setKeys(change: (keys: string[]) => string[]) {
    setUsual((current) => current && { ...current, unneeded: change(current.unneeded) })
  }

  function add(keys: string[]) {
    setKeys((current) => [...current.filter((key) => !keys.includes(key)), ...keys])
  }

  function drop(keys: string[]) {
    setKeys((current) => current.filter((key) => !keys.includes(key)))
  }

  async function mark({ keys }: Pick<MissingItem, 'keys'>, unneeded: boolean): Promise<boolean> {
    const [apply, undo] = unneeded ? [add, drop] : [drop, add]
    apply(keys)
    setError('')
    try {
      for (let from = 0; from < keys.length; from += keysAtOnce) {
        await quotesApi.markQuoteItemsUnneeded(quoteId, { keys: keys.slice(from, from + keysAtOnce), unneeded })
      }
      return true
    } catch (failure) {
      undo(keys)
      setError(errorMessage(failure))
      return false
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
