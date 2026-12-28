import { useState } from 'react'
import { lastPayHint, lastPayPerDay } from './crewPay.ts'
import type { Needed } from './useLoaded.ts'
import { useSettledLoad } from './useSettledLoad.ts'
import { crewsApi } from '../api/crews.ts'

type Source = {
  caseId: number | undefined
  crewName: string
  trade: string
  saved?: { text: string; byDay: boolean }
  followsLastTerms?: boolean
}

export type AgreedPayField = {
  text: string
  typed: string | null
  prefilled: boolean
  byDay: boolean
  hint: string
  lookup: Needed
  type: (text: string) => void
  chooseByDay: (byDay: boolean) => void
  reset: () => void
}

export function useAgreedPay({ caseId, crewName, trade, saved, followsLastTerms = false }: Source): AgreedPayField {
  const [typing, setTyping] = useState(saved?.text ? { text: saved.text, key: '' } : null)
  const [chosenByDay, setChosenByDay] = useState(saved ? saved.byDay : null)
  const name = crewName.trim()
  const source = caseId === undefined || !name ? null : `last-pay:${caseId}:${name}:${trade.trim()}`
  const lookup = useSettledLoad(source, () => crewsApi.crewLastPay(caseId ?? 0, name, trade.trim()).then((response) => response.last ?? null))
  const last = lookup.value
  const byDay = chosenByDay ?? (followsLastTerms && lastPayPerDay(last, trade))
  const key = `${source}:${byDay}`
  const typed = typing && (typing.text.trim() !== '' || typing.key === key) ? typing.text : null
  const hint = lastPayHint(last, trade, byDay)
  const prefill = typed === null ? (hint?.prefill ?? null) : null
  return {
    text: typed ?? (prefill === null ? '' : String(prefill)),
    typed,
    prefilled: prefill !== null,
    byDay,
    hint: hint?.text ?? '',
    lookup: { phase: typed === null ? lookup.phase : 'ready', reload: lookup.reload },
    type: (text) => {
      setTyping({ text, key })
      setChosenByDay(byDay)
    },
    chooseByDay: setChosenByDay,
    reset: () => setTyping(null),
  }
}
