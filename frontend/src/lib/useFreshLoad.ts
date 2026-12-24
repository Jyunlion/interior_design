import { useCallback, useEffect, useRef } from 'react'
import { useLatestCallback } from './useLatestCallback.ts'
import { useLatestRequest } from './useLatestRequest.ts'

export type FreshLoad = { load: () => Promise<void>; changed: () => void }

export function useFreshLoad<T>(key: string | number | object, request: () => Promise<T>, show: (value: T) => void, fail: (failure: unknown) => void): FreshLoad {
  const startRequest = useLatestRequest()
  const waiting = useRef(false)
  const requestLatest = useLatestCallback(request)
  const showLatest = useLatestCallback(show)
  const failLatest = useLatestCallback(fail)

  const load = useCallback(async () => {
    const isLatest = startRequest()
    waiting.current = true
    try {
      const value = await requestLatest()
      if (isLatest()) {
        waiting.current = false
        showLatest(value)
      }
    } catch (failure) {
      if (isLatest()) {
        waiting.current = false
        failLatest(failure)
      }
    }
  }, [startRequest, requestLatest, showLatest, failLatest])

  const changed = useCallback(() => {
    if (waiting.current) {
      void load()
    }
  }, [load])

  useEffect(() => {
    void load()
  }, [key, load])

  return { load, changed }
}
