import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CrewLastPay } from '../api/types.ts'
import { useAgreedPay } from './useAgreedPay.ts'
import { crewsApi } from '../api/crews.ts'

const last = (amount: number, perDay = false) => ({ amount, perDay, trade: '水電', caseName: '林宅', startsOn: '2026-11-01' }) as CrewLastPay
const pays: Record<string, CrewLastPay> = { 阿明: last(65000), 阿國: last(52000), 小陳: last(2800, true) }

function field(crewName: string, more = {}) {
  return renderHook((props: { crewName: string }) => useAgreedPay({ caseId: 7, trade: '水電', ...more, ...props }), { initialProps: { crewName } })
}

describe('useAgreedPay', () => {
  beforeEach(() => {
    vi.spyOn(crewsApi, 'crewLastPay').mockImplementation(async (_, name) => ({ last: pays[name] ?? null }))
  })
  afterEach(() => vi.restoreAllMocks())

  it('fills in the last pay, follows the chosen crew, and does not count as typing', async () => {
    const { result, rerender } = field('阿明')
    expect(result.current.lookup.phase).toBe('loading')
    await waitFor(() => expect(result.current).toMatchObject({ text: '65000', prefilled: true, typed: null }))
    rerender({ crewName: '阿國' })
    expect(result.current.text).toBe('')
    await waitFor(() => expect(result.current.text).toBe('52000'))
  })

  it('keeps what was typed when another crew is chosen, and offers the last pay again once it is emptied', async () => {
    const { result, rerender } = field('阿明')
    await waitFor(() => expect(result.current.text).toBe('65000'))
    act(() => result.current.type('40000'))
    rerender({ crewName: '阿國' })
    await waitFor(() => expect(result.current.hint).toContain('52,000'))
    expect(result.current.text).toBe('40000')
    act(() => result.current.type(''))
    expect(result.current.text).toBe('')
    rerender({ crewName: '阿明' })
    await waitFor(() => expect(result.current.text).toBe('65000'))
  })

  it('takes over the last way of paying only where it is asked to, and never after typing', async () => {
    const { result } = field('小陳', { followsLastTerms: true })
    await waitFor(() => expect(result.current).toMatchObject({ byDay: true, text: '2800' }))
    act(() => result.current.type('3000'))
    expect(result.current).toMatchObject({ byDay: true, text: '3000', typed: '3000' })
    act(() => result.current.chooseByDay(false))
    expect(result.current).toMatchObject({ byDay: false, text: '3000' })
  })

  it('says that the last pay did not load, and looks again when asked', async () => {
    vi.mocked(crewsApi.crewLastPay).mockRejectedValueOnce(new Error('offline'))
    const { result } = field('阿明')
    await waitFor(() => expect(result.current.lookup.phase).toBe('failed'))
    act(() => result.current.lookup.reload())
    await waitFor(() => expect(result.current.text).toBe('65000'))
  })
})
