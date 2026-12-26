import { useCallback, useEffect, useRef, useState } from 'react'
import { firstMeetingApi } from '../api/firstMeeting.ts'
import type { FirstMeeting, FirstMeetingAnswer, FirstMeetingApplyInput } from '../api/types.ts'
import { type Autosaver, createAutosaver } from './autosave.ts'
import { answersByKey, blankAnswer, type MeetingAnswers, ownQuestion } from './firstMeeting.ts'
import { loadUnsavedMeetingAnswers, saveUnsavedMeetingAnswers, type UnsavedMeetingAnswers } from './firstMeetingDraft.ts'
import type { SaveState } from './saveStatus.ts'
import { errorMessage } from '../api/request.ts'

function basisOf(answer: FirstMeetingAnswer | undefined): string {
  const { picked, value, note, skipped } = answer ?? blankAnswer('')
  return JSON.stringify([picked, value, note, skipped])
}

export function useFirstMeeting(caseId: number) {
  const [meeting, setMeeting] = useState<FirstMeeting | null>(null)
  const [answers, setAnswers] = useState<MeetingAnswers>({})
  const [error, setError] = useState('')
  const [saveState, setSaveState] = useState<SaveState>({ phase: 'idle' })
  const [busy, setBusy] = useState(false)
  const savers = useRef(new Map<string, Autosaver<FirstMeetingAnswer>>())
  const failed = useRef(new Set<string>())
  const stored = useRef<MeetingAnswers>({})
  const unsaved = useRef<UnsavedMeetingAnswers>({})

  const keepOnPhone = useCallback((key: string, answer: FirstMeetingAnswer | null) => {
    const { [key]: _, ...others } = unsaved.current
    unsaved.current = answer ? { ...others, [key]: { basis: unsaved.current[key]?.basis ?? basisOf(stored.current[key]), answer } } : others
    saveUnsavedMeetingAnswers(caseId, unsaved.current)
  }, [caseId])

  const queue = useCallback((answer: FirstMeetingAnswer) => {
    const { key } = answer
    const saver = savers.current.get(key) ?? createAutosaver<FirstMeetingAnswer>({
      save: async (sent) => {
        const saved = await firstMeetingApi.save(caseId, sent)
        stored.current = { ...stored.current, [key]: saved }
        const waiting = unsaved.current[key]?.answer
        keepOnPhone(key, null)
        if (waiting && waiting !== sent) {
          keepOnPhone(key, waiting)
        }
      },
      onState: (state) => {
        failed.current[state.phase === 'failed' ? 'add' : 'delete'](key)
        setSaveState(failed.current.size > 0 ? { phase: 'failed' } : state)
      },
      delayMs: 600,
    })
    savers.current.set(key, saver)
    keepOnPhone(key, answer)
    saver.queue(answer)
  }, [caseId, keepOnPhone])

  useEffect(() => {
    let active = true
    firstMeetingApi
      .get(caseId)
      .then((found) => {
        if (!active) {
          return
        }
        const saved = answersByKey(found.answers)
        const kept = Object.values(loadUnsavedMeetingAnswers(caseId)).filter(({ basis, answer }) => basis === basisOf(saved[answer.key]))
        stored.current = saved
        unsaved.current = {}
        saveUnsavedMeetingAnswers(caseId, {})
        setMeeting(found)
        setAnswers({ ...saved, ...answersByKey(kept.map(({ answer }) => answer)) })
        kept.forEach(({ answer }) => queue(answer))
      })
      .catch((failure) => active && setError(errorMessage(failure)))
    return () => {
      active = false
    }
  }, [caseId, queue])

  const flush = useCallback(async () => (await Promise.all([...savers.current.values()].map((saver) => saver.flush()))).every(Boolean), [])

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

  function answer(changed: FirstMeetingAnswer) {
    setAnswers((current) => ({ ...current, [changed.key]: changed }))
    queue(changed)
  }

  async function attempt<T>(work: () => Promise<T>): Promise<T | null> {
    setBusy(true)
    try {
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

  async function addQuestion(text: string): Promise<string> {
    const added = await attempt(() => firstMeetingApi.addQuestion(text))
    if (added) {
      setMeeting((current) => current && { ...current, ownQuestions: [...current.ownQuestions.filter(({ id }) => id !== added.id), added] })
    }
    return added ? ownQuestion(added).key : ''
  }

  async function retireQuestion(id: number, retired: boolean) {
    const changed = await attempt(() => firstMeetingApi.retireQuestion(id, retired))
    if (changed) {
      setMeeting((current) => current && { ...current, ownQuestions: current.ownQuestions.map((question) => (question.id === id ? changed : question)) })
    }
  }

  async function apply(input: FirstMeetingApplyInput): Promise<FirstMeeting | null> {
    if (!(await flush())) {
      setError('答案還沒傳上去，先存在這台裝置。連上網路後再按一次。')
      return null
    }
    const applied = await attempt(() => firstMeetingApi.apply(caseId, input))
    if (applied) {
      setMeeting(applied)
    }
    return applied
  }

  return { meeting, answers, error, busy, saveState, answer, flush, addQuestion, retireQuestion, apply }
}
