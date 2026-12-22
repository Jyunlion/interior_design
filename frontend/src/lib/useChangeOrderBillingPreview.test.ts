import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useChangeOrderBillingPreview } from './useChangeOrderBillingPreview.ts'

function respond(body: unknown) {
  return Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }))
}

describe('useChangeOrderBillingPreview', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('waits for typing to pause and hides the sentence when the sign flips', async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL) =>
      respond(String(input).includes('amount=-') ? { billing: { merged: false, periods: [{ number: 3, name: '尾款' }] } } : { billing: { merged: false, newPeriod: true, periods: [{ number: 4, name: '追加 #2 加插座' }] } }),
    )
    vi.stubGlobal('fetch', fetchMock)
    const { result, rerender } = renderHook(({ amount }) => useChangeOrderBillingPreview(7, 9, amount, '加插座', true), { initialProps: { amount: 3000 } })
    expect(fetchMock).not.toHaveBeenCalled()
    await act(() => vi.advanceTimersByTimeAsync(400))
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(String(fetchMock.mock.calls[0][0])).toContain('changeOrderId=9')
    expect(result.current).toBe('同意後這筆追加會另外新增一期「追加 #2 加插座」請款')

    rerender({ amount: -5000 })
    expect(result.current).toBe('')
    await act(() => vi.advanceTimersByTimeAsync(400))
    expect(result.current).toBe('同意後這筆減少會從工程款第 3 期（尾款）扣除')

    rerender({ amount: 0 })
    expect(result.current).toBe('')
    await act(() => vi.advanceTimersByTimeAsync(400))
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
})
