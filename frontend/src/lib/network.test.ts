import { afterEach, describe, expect, it, vi } from 'vitest'
import { isRetryableStatus, waitForRetry } from './network.ts'

describe('isRetryableStatus', () => {
  it('retries network failures, timeouts and server errors but not client errors', () => {
    expect([0, 408, 429, 500, 502, 503].every(isRetryableStatus)).toBe(true)
    expect([400, 401, 403, 404, 413, 422].some(isRetryableStatus)).toBe(false)
  })
})

describe('waitForRetry', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('resolves after the delay while online', async () => {
    vi.useFakeTimers()
    const done = vi.fn()
    void waitForRetry(2000, []).then(done)
    await vi.advanceTimersByTimeAsync(1999)
    expect(done).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(done).toHaveBeenCalled()
  })

  it('waits for the connection to come back while offline', async () => {
    vi.useFakeTimers()
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    const done = vi.fn()
    void waitForRetry(2000, []).then(done)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(done).not.toHaveBeenCalled()
    window.dispatchEvent(new Event('online'))
    await vi.advanceTimersByTimeAsync(0)
    expect(done).toHaveBeenCalled()
  })

  it('resolves when aborted', async () => {
    const controller = new AbortController()
    const waiting = waitForRetry(null, [controller.signal])
    controller.abort()
    await expect(waiting).resolves.toBeUndefined()
  })
})
