import { renderHook, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useQuickCases } from './useQuickCases.ts'

const listed = [
  { id: 9, name: '範例・老屋翻新', sample: true },
  { id: 4, name: '王宅' },
]

describe('useQuickCases', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  it('never offers the sample case, except on its own page', async () => {
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => Promise.resolve(new Response(JSON.stringify(String(input).endsWith('/api/cases') ? listed : []), { status: 200 }))))
    const elsewhere = renderHook(() => useQuickCases())
    await waitFor(() => expect(elsewhere.result.current.chosen?.id).toBe(4))
    expect(elsewhere.result.current.cases.map((c) => c.id)).toEqual([4])
    const onItsPage = renderHook(() => useQuickCases({ id: 9, name: '範例・老屋翻新' }))
    await waitFor(() => expect(onItsPage.result.current.cases.map((c) => c.id)).toEqual([9, 4]))
    expect(onItsPage.result.current.chosen?.id).toBe(9)
  })
})
