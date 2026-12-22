import { useEffect, useState } from 'react'
import { api, errorMessage } from '../api/client.ts'
import type { CaseCrewAssignment, OutletList } from '../api/types.ts'
import type { CrewNews } from '../lib/crewChanges.ts'

export type OutletCrews = {
  crews: CaseCrewAssignment[]
  news: CrewNews | null
  busy: boolean
  error: string
  tell: (crew: CaseCrewAssignment) => void
}

export function useOutletCrews(caseId: number, list: OutletList | null): OutletCrews {
  const [crews, setCrews] = useState<CaseCrewAssignment[]>([])
  const [told, setTold] = useState<{ crew: CaseCrewAssignment; token: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!list) {
      return
    }
    let active = true
    api
      .listCaseSchedule(caseId)
      .then((schedule) => active && setCrews(schedule.filter((crew) => crew.contentChange?.outlets)))
      .catch(() => active && setCrews([]))
    return () => {
      active = false
    }
  }, [caseId, list])

  async function tell(crew: CaseCrewAssignment) {
    setBusy(true)
    try {
      setTold({ crew, token: (await api.crewAssignmentLink(crew.id)).token })
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    }
    setBusy(false)
  }

  const latest = told && crews.find(({ id }) => id === told.crew.id)
  return { crews, news: told && latest ? { assignment: latest, before: latest.dateChange, token: told.token } : null, busy, error, tell: (crew) => void tell(crew) }
}
