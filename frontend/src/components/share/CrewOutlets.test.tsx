import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CrewOutletLine, ShareCrewOutlets } from '../../api/types.ts'
import CrewOutlets from './CrewOutlets.tsx'

const line: CrewOutletLine = { id: 1, space: '廚房', kind: '專用迴路', quantity: 1, heightCm: 110, purpose: '電鍋', note: '' }
const list: ShareCrewOutlets = { lines: [line], confirmedAt: '2026-12-22T03:00:00Z', previous: null, seen: 'v2' }

describe('CrewOutlets', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('says whether the client has confirmed and which line still waits for the designer', () => {
    const { rerender } = render(<CrewOutlets token="tok" outlets={list} onUpdated={() => undefined} />)
    expect(screen.getByText('業主已確認')).toBeTruthy()
    expect(screen.getByText('離地 110 cm')).toBeTruthy()
    expect(screen.queryByRole('region', { name: '開關插座改了' })).toBeNull()
    rerender(<CrewOutlets token="tok" outlets={{ ...list, confirmedAt: null, lines: [{ ...line, checking: true }] }} onUpdated={() => undefined} />)
    expect(screen.getByText('業主還沒確認，數量和高度可能會改，先不要開槽配線')).toBeTruthy()
    expect(screen.getByText('業主有補充，等設計師確認後再做這一項')).toBeTruthy()
  })

  it('shows what changed since the crew last looked and records that they saw this version', async () => {
    const fetched = vi.fn((_input: RequestInfo | URL, _init?: RequestInit) => Promise.resolve(new Response(JSON.stringify({ kind: 'crew' }), { status: 200, headers: { 'Content-Type': 'application/json' } })))
    vi.stubGlobal('fetch', fetched)
    const updated = vi.fn()
    render(<CrewOutlets token="tok" outlets={{ ...list, previous: [{ ...line, heightCm: 90 }] }} onUpdated={updated} />)
    expect(screen.getByRole('region', { name: '開關插座改了' }).textContent).toContain('「廚房：專用迴路（電鍋）」高度 90 cm 改成 110 cm')
    fireEvent.click(screen.getByRole('button', { name: '知道改了哪裡' }))
    await waitFor(() => expect(updated).toHaveBeenCalled())
    expect(String(fetched.mock.calls[0][0])).toContain('/share/tok/outlets-seen')
    expect(JSON.parse(String(fetched.mock.calls[0][1]?.body))).toEqual({ seen: 'v2' })
  })

  it('stays away when there is no list, but tells a crew that saw one that it is now empty', () => {
    const { container, rerender } = render(<CrewOutlets token="tok" outlets={undefined} onUpdated={() => undefined} />)
    expect(container.textContent).toBe('')
    rerender(<CrewOutlets token="tok" outlets={{ ...list, lines: [], confirmedAt: null, previous: [line] }} onUpdated={() => undefined} />)
    expect(screen.getByText('拿掉「廚房：專用迴路（電鍋） ×1」')).toBeTruthy()
  })
})
