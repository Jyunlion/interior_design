import { useEffect, useRef, useState } from 'react'
import { needsApi } from '../api/clientLists.ts'
import { firstMeetingApi } from '../api/firstMeeting.ts'
import { errorMessage } from '../api/request.ts'
import { storageApi } from '../api/storage.ts'
import type { Belongings, CabinetHoldsInput, FirstMeetingAnswer, NeedInput, StorageCheck } from '../api/types.ts'
import { type Autosaver, createAutosaver } from './autosave.ts'
import type { People } from './belongings.ts'
import { blankAnswer, withPeople } from './firstMeeting.ts'
import type { SaveState } from './saveStatus.ts'
import { useLoaded } from './useLoaded.ts'

type Waiting = { amounts: Belongings; household: FirstMeetingAnswer | null }

function withHousehold(answers: FirstMeetingAnswer[], household: FirstMeetingAnswer): FirstMeetingAnswer[] {
  return [...answers.filter(({ key }) => key !== household.key), household]
}

export function useStorageCheck(caseId: number) {
  const { value: loaded, error: loadError, set, reload } = useLoaded(`storage:${caseId}`, () => storageApi.get(caseId))
  const [changes, setChanges] = useState<Waiting>({ amounts: {}, household: null })
  const [saveState, setSaveState] = useState<SaveState>({ phase: 'idle' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const saver = useRef<Autosaver<Waiting> | null>(null)
  const unsent = useRef<Waiting>({ amounts: {}, household: null })

  useEffect(() => {
    const mine = createAutosaver<Waiting>({
      save: async (sent) => {
        await Promise.all([
          Object.keys(sent.amounts).length > 0 && storageApi.saveBelongings(caseId, sent.amounts),
          sent.household && firstMeetingApi.save(caseId, sent.household),
        ])
        if (unsent.current === sent) {
          unsent.current = { amounts: {}, household: null }
        }
      },
      onState: setSaveState,
      delayMs: 600,
    })
    saver.current = mine
    const flushSoon = () => void mine.flush()
    document.addEventListener('visibilitychange', flushSoon)
    window.addEventListener('online', flushSoon)
    return () => {
      document.removeEventListener('visibilitychange', flushSoon)
      window.removeEventListener('online', flushSoon)
      flushSoon()
    }
  }, [caseId])

  function queue(change: Partial<Waiting>) {
    const merge = (current: Waiting): Waiting => ({ amounts: { ...current.amounts, ...change.amounts }, household: change.household ?? current.household })
    unsent.current = merge(unsent.current)
    setChanges(merge)
    saver.current?.queue(unsent.current)
  }

  const check: StorageCheck | null = loaded && {
    ...loaded,
    amounts: { ...loaded.amounts, ...changes.amounts },
    answers: changes.household ? withHousehold(loaded.answers, changes.household) : loaded.answers,
  }

  async function attempt(work: () => Promise<StorageCheck>): Promise<boolean> {
    setBusy(true)
    try {
      set(await work())
      setError('')
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      return false
    } finally {
      setBusy(false)
    }
  }

  return {
    check,
    loadError,
    reload,
    busy,
    error,
    saveState,
    flush: () => saver.current?.flush() ?? Promise.resolve(true),
    own: (amounts: Belongings) => queue({ amounts }),
    live: (people: People) => {
      const known = check?.answers.find(({ key }) => key === 'household') ?? blankAnswer('household')
      const household = (['adults', 'children', 'elders'] as const).reduce((answer, who) => withPeople(answer, who, people[who]), { ...known, skipped: false })
      queue({ household })
    },
    setHolds: (cabinets: CabinetHoldsInput[]) => attempt(() => storageApi.setHolds(caseId, cabinets)),
    addNeed: (need: NeedInput) =>
      attempt(async () => {
        const { needs } = await needsApi.add(caseId, [need])
        return { ...(loaded as StorageCheck), needs: needs.filter(({ sourceKey }) => sourceKey.startsWith('storage:')) }
      }),
  }
}
