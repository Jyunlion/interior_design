import { useCallback, useEffect, useRef, useState } from 'react'
import type { TradeLines } from './tradeLists.ts'
import type { TradeTemplate } from './tradeTemplates.ts'
import { errorMessage } from '../api/request.ts'

export type StoredTemplate = TradeTemplate & { key: number }

export type TemplateSource = {
  load: () => Promise<TradeTemplate[]>
  replace: (lists: TradeLines[]) => Promise<TradeTemplate[]>
  reset: () => Promise<TradeTemplate[]>
}

export function useTradeTemplates({ load, replace, reset }: TemplateSource) {
  const [templates, setTemplates] = useState<StoredTemplate[] | null>(null)
  const [error, setError] = useState('')
  const stored = useRef<StoredTemplate[]>([])
  const lastKey = useRef(0)
  const lastChange = useRef<Promise<unknown>>(Promise.resolve())

  const newKey = useCallback(() => ++lastKey.current, [])

  const show = useCallback((next: StoredTemplate[]) => {
    stored.current = next
    setTemplates(next)
  }, [])

  const showAll = useCallback((lists: TradeTemplate[]) => show(lists.map((list) => ({ ...list, key: newKey() }))), [show, newKey])

  useEffect(() => {
    load()
      .then(showAll)
      .catch((failure) => setError(errorMessage(failure)))
  }, [load, showAll])

  const inTurn = useCallback((change: () => Promise<void>): Promise<void> => {
    const mine = lastChange.current.then(change)
    lastChange.current = mine.catch(() => undefined)
    return mine
  }, [])

  const change = useCallback(
    (edit: (current: (TradeLines & { key: number })[]) => (TradeLines & { key: number })[]) =>
      inTurn(async () => {
        const wanted = edit(stored.current)
        const saved = await replace(wanted.map(({ trade, lines }) => ({ trade, lines })))
        show(saved.map((list, index) => ({ ...list, key: wanted[index].key })))
      }),
    [inTurn, replace, show],
  )

  const put = useCallback(
    (key: number, list: TradeLines) => change((current) => (current.some((other) => other.key === key) ? current.map((other) => (other.key === key ? { key, ...list } : other)) : [...current, { key, ...list }])),
    [change],
  )

  const remove = useCallback((key: number) => change((current) => current.filter((other) => other.key !== key)), [change])

  const restoreExamples = useCallback(() => inTurn(async () => showAll(await reset())), [inTurn, showAll, reset])

  return { templates, error, newKey, put, remove, restoreExamples }
}
