import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ShareCrew, ShareView } from '../../api/types.ts'
import CrewLabor from './CrewLabor.tsx'

const crew: ShareCrew = {
  trade: '泥作',
  crewName: '阿土',
  startsOn: '2026-11-24',
  endsOn: '2026-12-05',
  note: '',
  siteRules: '',
  confirmedAt: null,
  confirmedBy: '',
  doneAt: null,
  doneBy: '',
  doneNote: '',
  unfinished: [],
  photoIds: [],
  drawings: [],
  reschedule: null,
  neighbors: [],
  work: { hasConfirmedQuote: false, items: [] },
}

const labor = { dayRate: 2500, claimed: 0, days: [{ workOn: '2026-11-30', workers: 2, note: '貼磚' }] }

describe('CrewLabor', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-01T03:00:00Z'))
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  it('shows nothing for a lump-sum schedule', () => {
    const { container } = render(<CrewLabor token="abc" crew={{ ...crew, labor: null }} onUpdated={() => {}} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('reports today with the stepper and shows the totals', async () => {
    const sent: unknown[] = []
    const updated: ShareView = { kind: 'crew', case: { name: '林宅', address: '', clientName: '' }, crew: { ...crew, labor } }
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        sent.push({ url: String(input), body: JSON.parse(String(init?.body)) })
        return Promise.resolve(new Response(JSON.stringify(updated), { status: 200, headers: { 'Content-Type': 'application/json' } }))
      }),
    )
    const onUpdated = vi.fn()
    render(<CrewLabor token="abc" crew={{ ...crew, labor }} onUpdated={onUpdated} />)
    expect(screen.getByText(/已出工 1 天/)).toHaveTextContent('已出工 1 天・共 2 工・應計 NT$ 5,000')
    expect(screen.getByRole('button', { name: '今天' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: '多一人' }))
    fireEvent.click(screen.getByRole('button', { name: '多一人' }))
    fireEvent.click(screen.getByRole('button', { name: '回報今天出工 3 人' }))
    await vi.waitFor(() => expect(onUpdated).toHaveBeenCalledWith(updated))
    expect(sent).toEqual([{ url: '/api/share/abc/labor-days', body: { name: '阿土', workOn: '2026-12-01', workers: 3, note: '' } }])
  })

  it('loads a reported day to fix it', () => {
    render(<CrewLabor token="abc" crew={{ ...crew, labor }} onUpdated={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: '昨天 ✓2' }))
    expect(screen.getByLabelText('備註（選填）')).toHaveValue('貼磚')
    expect(screen.getByRole('button', { name: '昨天改成 2 人' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '少一人' })).toBeEnabled()
  })
})
