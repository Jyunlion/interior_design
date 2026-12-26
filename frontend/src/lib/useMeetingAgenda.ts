import { useCallback, useEffect, useRef, useState } from 'react'
import { agendaApi } from '../api/agenda.ts'
import type { AgendaLine, AgendaLineInput, Case, MeetingAgenda, MeetingNote } from '../api/types.ts'
import { type Autosaver, createAutosaver } from './autosave.ts'
import { agendaEdit, isWritten } from './meetingAgenda.ts'
import { meetingChanges } from './meetingChanges.ts'
import { casePageApi } from '../api/casePage.ts'
import { errorMessage } from '../api/request.ts'

const ownKinds: AgendaLine['kind'][] = ['own', 'promise']

export function useMeetingAgenda(caseId: number) {
  const [caseData, setCaseData] = useState<Case | null>(null)
  const [agenda, setAgenda] = useState<MeetingAgenda | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const savers = useRef(new Map<string, Autosaver<AgendaLineInput>>())
  const picking = useRef(Promise.resolve(true))
  const typedMeanwhile = useRef(new Map<string, AgendaLine>())
  const [changes, setChanges] = useState<string[]>([])

  useEffect(() => {
    let active = true
    Promise.all([casePageApi.getCase(caseId), agendaApi.get(caseId)])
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

  const start = useCallback(async () => {
    const found = meetingChanges(await agendaApi.start(caseId))
    setChanges(found)
    return found
  }, [caseId])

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
    typedMeanwhile.current.set(line.key, line)
    setAgenda((current) => current && { ...current, lines: current.lines.map((other) => (other.key === line.key ? line : other)) })
    saverOf(line.key).queue(agendaEdit(line))
  }

  function showPicked(keys: string[], picked: boolean) {
    setAgenda((current) => current && { ...current, lines: current.lines.map((line) => (keys.includes(line.key) ? { ...line, picked, leaving: !picked && ownKinds.includes(line.kind) } : line)) })
  }

  async function sendPicks(lines: AgendaLine[], picked: boolean): Promise<boolean> {
    const undo = () => showPicked(lines.map(({ key }) => key), !picked)
    if (!(await flush())) {
      undo()
      return false
    }
    try {
      await agendaApi.pick(caseId, lines, picked)
      setError('')
      return true
    } catch (failure) {
      undo()
      setError(errorMessage(failure))
      return false
    }
  }

  function pick(lines: AgendaLine[], picked: boolean) {
    const changed = lines.filter((line) => line.picked !== picked && (picked || !isWritten(line)))
    if (changed.length === 0) {
      return
    }
    showPicked(changed.map(({ key }) => key), picked)
    picking.current = picking.current.then(async (saved) => (await sendPicks(changed, picked)) && saved)
  }

  async function picksSaved(): Promise<boolean> {
    const saved = await picking.current
    picking.current = Promise.resolve(true)
    return saved
  }

  async function attempt<T>(work: () => Promise<T>): Promise<T | null> {
    setBusy(true)
    try {
      if (!(await picksSaved()) || !(await flush())) {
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

  function inShownOrder(lines: AgendaLine[]): AgendaLine[] {
    const shown = agenda?.lines.map(({ key }) => key) ?? []
    const known = lines.filter(({ key }) => shown.includes(key)).sort((a, b) => shown.indexOf(a.key) - shown.indexOf(b.key))
    return [...known, ...lines.filter(({ key }) => !shown.includes(key))]
  }

  async function change(work: () => Promise<MeetingAgenda>): Promise<boolean> {
    const changed = await attempt(() => {
      typedMeanwhile.current.clear()
      return work()
    })
    if (changed) {
      const typed = typedMeanwhile.current
      setAgenda({ ...changed, lines: changed.lines.map((line) => ({ ...line, ...(typed.has(line.key) && { outcome: typed.get(line.key)!.outcome, decision: typed.get(line.key)!.decision }) })) })
    }
    return changed !== null
  }

  return {
    caseData,
    agenda,
    changes,
    error,
    busy,
    start,
    answer,
    flush,
    pick,
    save: (input: AgendaLineInput) => change(() => agendaApi.save(caseId, input)),
    add: (title: string) => change(() => agendaApi.add(caseId, title)),
    choose: (optionId: number, chosen: boolean) =>
      change(async () => {
        await start()
        await agendaApi.choose(optionId, chosen)
        const chosenAgenda = await agendaApi.get(caseId)
        return { ...chosenAgenda, lines: inShownOrder(chosenAgenda.lines) }
      }),
    createMeeting: (): Promise<MeetingNote | null> => attempt(async () => agendaApi.createMeeting(caseId, await start())),
  }
}
