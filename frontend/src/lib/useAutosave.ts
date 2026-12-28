import { useEffect, useMemo, useState } from 'react'
import { createAutosaver } from './autosave.ts'
import type { SaveState } from './saveStatus.ts'
import { errorMessage } from '../api/request.ts'

export function useAutosave<T>(save: (value: T) => Promise<unknown>, value: T, edits: number) {
  const [saveState, setSaveState] = useState<SaveState>({ phase: 'idle' })
  const [saveError, setSaveError] = useState('')

  const autosaver = useMemo(
    () =>
      createAutosaver<T>({
        save,
        onState: (state, failure) => {
          setSaveState(state)
          setSaveError(failure === undefined ? '' : errorMessage(failure))
        },
      }),
    [save],
  )

  useEffect(() => {
    if (edits > 0) {
      autosaver.queue(value)
    }
  }, [autosaver, value, edits])

  useEffect(() => {
    const flushSoon = () => void autosaver.flush()
    const flushWhenHidden = () => {
      if (document.visibilityState === 'hidden') {
        flushSoon()
      }
    }
    document.addEventListener('visibilitychange', flushWhenHidden)
    window.addEventListener('online', flushSoon)
    return () => {
      document.removeEventListener('visibilitychange', flushWhenHidden)
      window.removeEventListener('online', flushSoon)
      flushSoon()
    }
  }, [autosaver])

  return { flush: autosaver.flush, stop: autosaver.stop, saveState, saveError }
}
