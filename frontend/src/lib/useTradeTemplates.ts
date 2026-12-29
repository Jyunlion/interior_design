import { useCallback, useEffect, useRef, useState } from 'react'
import type { TradeLines } from './tradeLists.ts'
import type { TradeTemplate } from './tradeTemplates.ts'
import { errorMessage } from '../api/request.ts'

export type Kept<Template> = Template & { key: number }

export type StoredTemplate = Kept<TradeTemplate>

export type ListSource<Input, Template extends Input> = {
  load: () => Promise<Template[]>
  replace: (lists: Input[]) => Promise<Template[]>
  reset: () => Promise<Template[]>
  asInput: (template: Input) => Input
}

export type TemplateSource = Omit<ListSource<TradeLines, TradeTemplate>, 'asInput'>

export function useTemplateList<Input extends object, Template extends Input>({ load, replace, reset, asInput }: ListSource<Input, Template>) {
  const [templates, setTemplates] = useState<Kept<Template>[] | null>(null)
  const [error, setError] = useState('')
  const stored = useRef<Kept<Template>[]>([])
  const lastKey = useRef(0)
  const lastChange = useRef<Promise<unknown>>(Promise.resolve())

  const newKey = useCallback(() => ++lastKey.current, [])

  const show = useCallback((next: Kept<Template>[]) => {
    stored.current = next
    setTemplates(next)
  }, [])

  const showAll = useCallback((lists: Template[]) => show(lists.map((list) => ({ ...list, key: newKey() }))), [show, newKey])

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
    (edit: (current: Kept<Input>[]) => Kept<Input>[]) =>
      inTurn(async () => {
        const wanted = edit(stored.current)
        const saved = await replace(wanted.map(asInput))
        show(saved.map((list, index) => ({ ...list, key: wanted[index].key })))
      }),
    [inTurn, replace, asInput, show],
  )

  const put = useCallback(
    (key: number, list: Input) => change((current) => (current.some((other) => other.key === key) ? current.map((other) => (other.key === key ? { key, ...list } : other)) : [...current, { key, ...list }])),
    [change],
  )

  const remove = useCallback((key: number) => change((current) => current.filter((other) => other.key !== key)), [change])

  const restoreExamples = useCallback(() => inTurn(async () => showAll(await reset())), [inTurn, showAll, reset])

  return { templates, error, newKey, put, remove, restoreExamples }
}

const asTradeLines = ({ trade, lines }: TradeLines): TradeLines => ({ trade, lines })

export function useTradeTemplates(source: TemplateSource) {
  return useTemplateList<TradeLines, TradeTemplate>({ ...source, asInput: asTradeLines })
}
