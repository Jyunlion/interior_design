import { useEffect, useState } from 'react'
import { api } from '../api/client.ts'
import type { Case, Studio } from '../api/types.ts'
import { mightBeFirstDay } from './firstDay.ts'

export type FirstDayState = { studio: Studio | null } | null | undefined

async function noQuoteYet(cases: Case[]): Promise<boolean> {
  if (cases.length === 0) {
    const archived = await api.listCases(true)
    return archived.length === 0
  }
  const paperwork = await Promise.all(
    cases.flatMap((c) => [api.listQuotes(c.id), api.listDesignAgreements(c.id).catch(() => [])]),
  )
  return paperwork.every((documents) => documents.length === 0)
}

export function useFirstDay(cases: Case[] | null, enabled: boolean): FirstDayState {
  const [state, setState] = useState<FirstDayState>(undefined)

  useEffect(() => {
    if (!enabled || !cases || !mightBeFirstDay(cases)) {
      return
    }
    let active = true
    Promise.all([noQuoteYet(cases), api.getStudio().catch(() => null)])
      .then(([fresh, studio]) => active && setState(fresh ? { studio } : null))
      .catch(() => active && setState(null))
    return () => {
      active = false
    }
  }, [cases, enabled])

  if (!enabled || (cases && !mightBeFirstDay(cases))) {
    return null
  }
  return cases ? state : undefined
}
