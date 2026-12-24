import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { showQuickPageCase, useQuickPageCase } from './quickPageCase.ts'

describe('useQuickPageCase', () => {
  it('follows the case page that is open, also when the next page arrives before the last one leaves', async () => {
    const { result } = renderHook(useQuickPageCase)
    const leaveFirst = await act(async () => showQuickPageCase({ id: 1, name: '大安陳宅' }))
    expect(result.current?.id).toBe(1)

    const leaveSecond = await act(async () => showQuickPageCase({ id: 2, name: '信義林宅' }))
    act(leaveFirst)
    expect(result.current?.id).toBe(2)

    act(leaveSecond)
    expect(result.current).toBeUndefined()
  })
})
