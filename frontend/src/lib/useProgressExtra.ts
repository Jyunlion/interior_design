import { useEffect, useState } from 'react'
import type { ShareView } from '../api/types.ts'
import { ApiError, errorMessage, isRetryableError } from '../api/request.ts'
import { shareApi } from '../api/share.ts'

export type SharedFailure = { message: string; retryable: boolean; notYet?: boolean }

type Loaded<T> = { view: ShareView; progress: NonNullable<ShareView['progress']>; extra: T }

export function useProgressExtra<T>(token: string, read: (token: string) => Promise<T>, missing: string) {
  const [loaded, setLoaded] = useState<Loaded<T> | null>(null)
  const [failure, setFailure] = useState<SharedFailure | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const reading = Promise.allSettled([read(token)])
    async function load() {
      let notYet = false
      try {
        const view = await shareApi.getShare(token)
        if (view.kind !== 'progress' || !view.progress) {
          throw new ApiError(404, 'not_found', missing)
        }
        const [extra] = await reading
        if (extra.status === 'rejected') {
          notYet = extra.reason instanceof ApiError && extra.reason.status === 404
          throw extra.reason
        }
        setLoaded({ view, progress: view.progress, extra: extra.value })
      } catch (error) {
        setFailure({ message: errorMessage(error), retryable: isRetryableError(error), notYet })
      }
    }
    void load()
  }, [token, read, missing, attempt])

  function retry() {
    setFailure(null)
    setAttempt((times) => times + 1)
  }

  return { loaded, failure, retry }
}
