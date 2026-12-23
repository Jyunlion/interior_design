import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { loadLimitMs } from './loadWithin.ts'
import { useLoaded } from './useLoaded.ts'
import { useWhenLoaded } from './useWhenLoaded.ts'

function deferred<T>() {
  let resolve: (value: T) => void = () => undefined
  let reject: (failure: Error) => void = () => undefined
  const promise = new Promise<T>((done, fail) => {
    resolve = done
    reject = fail
  })
  return { promise, resolve, reject }
}

function waitingOn(loads: Promise<string>[]) {
  const acted: (string | null)[] = []
  let calls = 0
  const hook = renderHook(() => {
    const info = useLoaded('one', () => loads[calls++])
    const when = useWhenLoaded([info], () => acted.push(info.value))
    return { info, when }
  })
  return { ...hook, acted }
}

afterEach(() => vi.useRealTimers())

describe('useWhenLoaded', () => {
  it('acts in the same tap when everything is loaded', async () => {
    const { result, acted } = waitingOn([Promise.resolve('a')])
    await waitFor(() => expect(result.current.info.phase).toBe('ready'))
    act(() => {
      result.current.when.start()
      expect(acted).toEqual(['a'])
    })
  })

  it('acts once with what arrived, however often it was tapped while waiting', async () => {
    const load = deferred<string>()
    const { result, acted } = waitingOn([load.promise])
    act(() => result.current.when.start())
    act(() => result.current.when.start())
    expect(result.current.when.waiting).toBe(true)
    await act(async () => load.resolve('late'))
    expect(acted).toEqual(['late'])
    expect(result.current.when.waiting).toBe(false)
  })

  it('does not act once cancelled', async () => {
    const load = deferred<string>()
    const { result, acted } = waitingOn([load.promise])
    act(() => result.current.when.start())
    act(() => result.current.when.cancel())
    await act(async () => load.resolve('late'))
    expect(acted).toEqual([])
  })

  it('reports a failure, and trying again loads again before acting', async () => {
    const first = deferred<string>()
    const second = deferred<string>()
    const { result, acted } = waitingOn([first.promise, second.promise])
    act(() => result.current.when.start())
    await act(async () => first.reject(new Error('offline')))
    expect(result.current.when.failed).toBe(true)
    expect(acted).toEqual([])
    act(() => result.current.when.start())
    expect(result.current.when.waiting).toBe(true)
    await act(async () => second.resolve('b'))
    expect(acted).toEqual(['b'])
  })

  it('gives up after the limit instead of waiting forever, and an old answer never replaces a newer one', async () => {
    vi.useFakeTimers()
    const first = deferred<string>()
    const { result } = waitingOn([first.promise, Promise.resolve('new')])
    act(() => result.current.when.start())
    await act(async () => vi.advanceTimersByTime(loadLimitMs))
    expect(result.current.when.failed).toBe(true)
    await act(async () => result.current.when.start())
    expect(result.current.info.value).toBe('new')
    await act(async () => first.resolve('old'))
    expect(result.current.info.value).toBe('new')
  })
})
