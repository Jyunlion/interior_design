import { useCallback, useEffect, useRef, useState } from 'react'
import { loadWithin } from './loadWithin.ts'
import { useLatestCallback } from './useLatestCallback.ts'
import { ApiError, errorMessage } from '../api/request.ts'

type State<T> = { key: string | null; phase: 'loading' | 'ready' | 'failed'; value: T | null; error: string; missing: boolean }

export type Needed = { phase: State<unknown>['phase']; reload: () => void }

export function allOf(needs: Needed[]): Needed {
  const phase = needs.some((need) => need.phase === 'failed') ? 'failed' : needs.some((need) => need.phase === 'loading') ? 'loading' : 'ready'
  return { phase, reload: () => needs.filter((need) => need.phase === 'failed').forEach((need) => need.reload()) }
}

export type NeededCase = Needed & { missing: boolean }

export type Loaded<T> = NeededCase & { value: T | null; error: string; set: (value: T) => void; change: (next: (latest: T) => T) => void }

const blank = { phase: 'loading', value: null, error: '', missing: false } as const

export function useLoaded<T>(key: string | null, load: () => Promise<T>): Loaded<T> {
  const [state, setState] = useState<State<T>>({ key, ...blank })
  const latestLoad = useLatestCallback(load)
  const source = useRef(0)
  const attempt = useRef(0)
  const accepted = useRef(0)

  const start = useCallback(() => {
    if (key === null) {
      return
    }
    const from = source.current
    const mine = ++attempt.current
    const accept = (value: T) => {
      if (source.current === from && accepted.current < mine) {
        accepted.current = mine
        setState({ key, ...blank, phase: 'ready', value })
      }
    }
    loadWithin(latestLoad, accept).then(accept, (failure: unknown) => {
      if (source.current === from && attempt.current === mine) {
        setState((current) => (current.key === key && current.phase === 'ready' ? current : { key, phase: 'failed', value: null, error: errorMessage(failure), missing: failure instanceof ApiError && failure.status === 404 }))
      }
    })
  }, [key, latestLoad])

  useEffect(() => {
    start()
    const owner = source
    return () => {
      owner.current++
    }
  }, [start])

  const reload = useCallback(() => {
    setState((current) => (current.key === key && current.phase === 'ready' ? current : { key, ...blank }))
    start()
  }, [key, start])

  const set = useCallback(
    (value: T) => {
      source.current++
      setState({ key, ...blank, phase: 'ready', value })
    },
    [key],
  )

  const current = state.key === key ? state : { key, ...blank }
  const change = useLatestCallback((next: (latest: T) => T) => {
    if (current.value === null) {
      reload()
      return
    }
    source.current++
    setState((latest) => (latest.key === key && latest.value !== null ? { ...latest, value: next(latest.value) } : latest))
  })
  return { phase: current.phase, value: current.value, error: current.error, missing: current.missing, reload, set, change }
}
