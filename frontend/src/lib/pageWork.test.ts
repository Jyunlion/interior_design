import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { oneAtATime, pageWork, whenIdle, whenPageReady } from './pageWork.ts'

describe('whenIdle', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('runs the task later and can be cancelled', () => {
    vi.useFakeTimers()
    vi.stubGlobal('requestIdleCallback', undefined)
    const task = vi.fn()
    const cancel = whenIdle(task)
    cancel()
    vi.runAllTimers()
    expect(task).not.toHaveBeenCalled()
    whenIdle(task)
    vi.runAllTimers()
    expect(task).toHaveBeenCalledTimes(1)
  })
})

describe('oneAtATime', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('starts each task in its own idle moment, after the one before is done', async () => {
    const idle: (() => void)[] = []
    vi.stubGlobal('requestIdleCallback', (task: () => void) => idle.push(task))
    vi.stubGlobal('cancelIdleCallback', () => undefined)
    const nextIdle = async () => {
      idle.shift()?.()
      await new Promise((settled) => setTimeout(settled))
    }
    const finish: (() => void)[] = []
    const started: string[] = []
    const task = (name: string) => () => {
      started.push(name)
      return new Promise<void>((done) => finish.push(done))
    }
    const all = oneAtATime([task('a'), task('b')])
    expect(started).toEqual([])
    await nextIdle()
    expect(started).toEqual(['a'])
    await nextIdle()
    expect(started).toEqual(['a'])
    finish[0]()
    await nextIdle()
    expect(idle).toHaveLength(1)
    expect(started).toEqual(['a'])
    await nextIdle()
    expect(started).toEqual(['a', 'b'])
    finish[1]()
    await all
  })

  it('does not wait long between tasks on browsers without idle callbacks', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('requestIdleCallback', undefined)
    const task = vi.fn(async () => undefined)
    void oneAtATime(Array.from({ length: 60 }, () => task))
    await vi.advanceTimersByTimeAsync(4000)
    expect(task).toHaveBeenCalledTimes(60)
  })
})

describe('whenPageReady', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.stubGlobal('requestIdleCallback', (task: () => void) => setTimeout(task, 0))
    vi.stubGlobal('cancelIdleCallback', (handle: number) => clearTimeout(handle))
  })

  afterEach(async () => {
    await vi.runAllTimersAsync()
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  function slowWork(ms: number) {
    void pageWork(new Promise((done) => setTimeout(done, ms)))
  }

  it('waits for what the page is still loading, and for what that leads to', async () => {
    const task = vi.fn()
    setTimeout(() => slowWork(1000), 1200)
    slowWork(1000)
    whenPageReady(task)
    await vi.advanceTimersByTimeAsync(2100)
    expect(task).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1000)
    expect(task).toHaveBeenCalledTimes(1)
  })

  it('goes on when an answer fails, and does not wait forever for one that never comes', async () => {
    const failed = vi.fn()
    void pageWork(Promise.reject(new Error('offline'))).catch(() => undefined)
    whenPageReady(failed)
    await vi.advanceTimersByTimeAsync(500)
    expect(failed).toHaveBeenCalledTimes(1)

    const hanging = vi.fn()
    slowWork(60_000)
    whenPageReady(hanging)
    await vi.advanceTimersByTimeAsync(9000)
    expect(hanging).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(2000)
    expect(hanging).toHaveBeenCalledTimes(1)
  })

  it('does nothing once cancelled', async () => {
    const task = vi.fn()
    whenPageReady(task)()
    await vi.advanceTimersByTimeAsync(20_000)
    expect(task).not.toHaveBeenCalled()
  })
})
