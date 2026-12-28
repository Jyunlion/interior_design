import { useEffect, useState } from 'react'
import type { CaseCrewAssignment } from '../api/types.ts'
import { useGuardedSend } from '../lib/unsavedEdits.ts'
import type { CrewNews } from '../lib/crewChanges.ts'
import { casePageApi } from '../api/casePage.ts'
import { errorMessage } from '../api/request.ts'

export type ListCrews = {
  crews: CaseCrewAssignment[]
  finished: CaseCrewAssignment[]
  news: CrewNews | null
  busy: boolean
  error: string
  tell: (crew: CaseCrewAssignment) => void
}

export function useListCrews(caseId: number, section: 'outlets' | 'lights' | 'doors' | 'aircons' | 'cabinets', list: object | null): ListCrews {
  const [schedule, setSchedule] = useState<CaseCrewAssignment[]>([])
  const [told, setTold] = useState<{ crew: CaseCrewAssignment; token: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!list) {
      return
    }
    let active = true
    casePageApi
      .listCaseSchedule(caseId)
      .then((found) => active && setSchedule(found))
      .catch(() => active && setSchedule([]))
    return () => {
      active = false
    }
  }, [caseId, list])

  const tell = useGuardedSend(async (crew: CaseCrewAssignment) => {
    setBusy(true)
    try {
      setTold({ crew, token: (await casePageApi.crewAssignmentLink(crew.id)).token })
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    }
    setBusy(false)
  })

  const crews = schedule.filter((crew) => crew.contentChange?.[section])
  const finished = schedule.filter((crew) => crew.doneChange?.[section])
  const latest = told && crews.find(({ id }) => id === told.crew.id)
  return { crews, finished, news: told && latest ? { assignment: latest, before: latest.dateChange, token: told.token } : null, busy, error, tell }
}
