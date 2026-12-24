import { useEffect, useState } from 'react'
import { api } from '../api/client.ts'
import { todayInTaipei } from './format.ts'
import { listRealCases } from './realCases.ts'
import { guessCase, lastCaseId, quickCases, rememberCases, rememberedCases, type QuickCase } from './quickCases.ts'
import { useLatestCallback } from './useLatestCallback.ts'
import { useLoaded } from './useLoaded.ts'

const guessWithinMs = 1500

export type QuickCaseChoice = {
  cases: QuickCase[]
  chosen: QuickCase | undefined
  phase: 'loading' | 'ready' | 'failed'
  choose: (caseId: number) => void
  reload: () => void
}

export function useQuickCases(pageCase?: { id: number; name: string }): QuickCaseChoice {
  const [today] = useState(todayInTaipei)
  const [remembered] = useState(() => rememberedCases(today))
  const listed = useLoaded('cases', listRealCases)
  const visits = useLoaded(today, () => api.listAppointments(today, today))
  const crews = useLoaded(today, () => api.listSchedule(today, today))
  const [chosenId, setChosenId] = useState(() => pageCase?.id ?? (remembered.fromToday ? guessCase(remembered.cases, lastCaseId())?.id : undefined))

  const known = listed.value ? quickCases(listed.value, visits.value ?? [], crews.value ?? [], today) : remembered.cases
  const cases = pageCase && !known.some((c) => c.id === pageCase.id) ? [{ id: pageCase.id, name: pageCase.name, today: '' }, ...known] : known
  const chosen = cases.find((c) => c.id === chosenId)
  const allRead = listed.phase === 'ready' && visits.phase === 'ready' && crews.phase === 'ready'
  const settled = listed.phase !== 'loading' && visits.phase !== 'loading' && crews.phase !== 'loading'

  const guess = useLatestCallback(() => {
    if (!chosen) {
      setChosenId(guessCase(cases, lastCaseId())?.id)
    }
  })

  const remember = useLatestCallback(() => rememberCases(today, known))
  useEffect(() => {
    if (allRead) {
      remember()
    }
  }, [allRead, remember])

  useEffect(() => {
    if (settled) {
      guess()
      return
    }
    const timer = window.setTimeout(guess, guessWithinMs)
    return () => window.clearTimeout(timer)
  }, [settled, guess])

  return {
    cases,
    chosen,
    phase: cases.length > 0 ? 'ready' : listed.phase,
    choose: setChosenId,
    reload: listed.reload,
  }
}
