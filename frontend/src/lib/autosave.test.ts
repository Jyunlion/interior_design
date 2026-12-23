import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { autosaveStatusText, createAutosaver } from './autosave.ts'

describe('createAutosaver', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('saves only the last value once typing pauses', async () => {
    const save = vi.fn().mockResolvedValue(undefined)
    const saver = createAutosaver<string>({ save, onState: () => undefined })
    saver.queue('a')
    saver.queue('ab')
    expect(save).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1200)
    expect(save.mock.calls).toEqual([['ab']])
  })

  it('never runs two saves at once and finishes with the newest value', async () => {
    let release: () => void = () => undefined
    const save = vi.fn().mockImplementationOnce(() => new Promise<void>((resolve) => (release = resolve))).mockResolvedValue(undefined)
    const saver = createAutosaver<string>({ save, onState: () => undefined })
    saver.queue('first')
    const flushed = saver.flush()
    saver.queue('second')
    await vi.advanceTimersByTimeAsync(1200)
    expect(save).toHaveBeenCalledTimes(1)
    release()
    expect(await flushed).toBe(true)
    expect(save.mock.calls).toEqual([['first'], ['second']])
  })

  it('keeps the value after a failure and retries by itself', async () => {
    const save = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(undefined)
    const states: string[] = []
    const saver = createAutosaver<string>({ save, onState: (state) => states.push(state.phase) })
    saver.queue('kept')
    expect(await saver.flush()).toBe(false)
    await vi.advanceTimersByTimeAsync(5000)
    expect(save.mock.calls).toEqual([['kept'], ['kept']])
    expect(states).toEqual(['saving', 'failed', 'saving', 'saved'])
  })

  it('drops unsaved work once stopped', async () => {
    const save = vi.fn().mockResolvedValue(undefined)
    const saver = createAutosaver<string>({ save, onState: () => undefined })
    saver.queue('deleted')
    saver.stop()
    await vi.advanceTimersByTimeAsync(10000)
    expect(await saver.flush()).toBe(true)
    expect(save).not.toHaveBeenCalled()
  })
})

describe('autosaveStatusText', () => {
  it('says when work is safe and when it is not', () => {
    expect(autosaveStatusText({ phase: 'saved', at: new Date('2026-12-22T04:05:00Z') })).toBe('已自動儲存 12:05')
    expect(autosaveStatusText({ phase: 'failed' })).toContain('不要關閉頁面')
  })
})
