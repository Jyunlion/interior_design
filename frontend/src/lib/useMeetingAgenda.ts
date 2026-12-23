import { useCallback, useEffect, useRef, useState } from 'react'
import { agendaApi, api, errorMessage } from '../api/client.ts'
import type { AgendaLine, AgendaLineInput, Case, MeetingAgenda, MeetingNote } from '../api/types.ts'
import { type Autosaver, createAutosaver } from './autosave.ts'
import { agendaEdit } from './meetingAgenda.ts'

export function useMeetingAgenda(caseId: number) {
  const [caseData, setCaseData] = useState<Case | null>(null)
  const [agenda, setAgenda] = useState<MeetingAgenda | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const savers = useRef(new Map<string, Autosaver<AgendaLineInput>>())

  useEffect(() => {
    let active = true
    Promise.all([api.getCase(caseId), agendaApi.get(caseId)])
      .then(([foundCase, foundAgenda]) => {
        if (active) {
          setCaseData(foundCase)
          setAgenda(foundAgenda)
        }
      })
      .catch((failure) => active && setError(errorMessage(failure)))
    return () => {
      active = false
    }
  }, [caseId])

  const flush = useCallback(async () => {
    const saved = await Promise.all([...savers.current.values()].map((saver) => saver.flush()))
    return saved.every(Boolean)
  }, [])

  useEffect(() => {
    const flushSoon = () => void flush()
    document.addEventListener('visibilitychange', flushSoon)
    window.addEventListener('online', flushSoon)
    return () => {
      document.removeEventListener('visibilitychange', flushSoon)
      window.removeEventListener('online', flushSoon)
      flushSoon()
    }
  }, [flush])

  function saverOf(key: string): Autosaver<AgendaLineInput> {
    const known = savers.current.get(key)
    if (known) {
      return known
    }
    const saver = createAutosaver<AgendaLineInput>({
      save: (input) => agendaApi.save(caseId, input),
      onState: (state, failure) => {
        if (state.phase === 'failed') {
          setError(`還沒存成功，會自動再試：${errorMessage(failure)}`)
        } else if (state.phase === 'saved') {
          setError('')
        }
      },
    })
    savers.current.set(key, saver)
    return saver
  }

  function answer(line: AgendaLine) {
    setAgenda((current) => current && { ...current, lines: current.lines.map((other) => (other.key === line.key ? line : other)) })
    saverOf(line.key).queue(agendaEdit(line))
  }

  async function attempt<T>(work: () => Promise<T>): Promise<T | null> {
    setBusy(true)
    try {
      if (!(await flush())) {
        return null
      }
      const result = await work()
      setError('')
      return result
    } catch (failure) {
      setError(errorMessage(failure))
      return null
    } finally {
      setBusy(false)
    }
  }

  async function change(work: () => Promise<MeetingAgenda>): Promise<boolean> {
    const changed = await attempt(work)
    if (changed) {
      setAgenda(changed)
    }
    return changed !== null
  }

  return {
    caseData,
    agenda,
    error,
    busy,
    answer,
    flush,
    save: (input: AgendaLineInput) => change(() => agendaApi.save(caseId, input)),
    add: (title: string) => change(() => agendaApi.add(caseId, title)),
    createMeeting: (): Promise<MeetingNote | null> => attempt(() => agendaApi.createMeeting(caseId)),
  }
}
