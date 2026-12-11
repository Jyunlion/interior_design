import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CrewAssignment } from '../api/types.ts'
import UpcomingCrews from './UpcomingCrews.tsx'

function assignment(id: number, trade: string, startsOn: string, endsOn: string): CrewAssignment {
  return { id, caseId: 1, caseName: '王宅', caseAddress: '', siteRules: '', trade, crewName: '', crewPhone: '', startsOn, endsOn, note: '', confirmedAt: null, confirmedBy: '', doneAt: null, doneBy: '', doneNote: '', unfinished: [], photoIds: [], reschedule: null }
}

describe('UpcomingCrews', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('groups crews on site today and tomorrow', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-10T02:00:00Z'))
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      expect(String(input)).toContain('from=2026-12-10&to=2026-12-11')
      const body = [{ ...assignment(1, '水電', '2026-12-09', '2026-12-11'), crewName: '阿明', crewPhone: '0912-345-678' }, assignment(2, '泥作', '2026-12-11', '2026-12-11')]
      return Promise.resolve(new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } }))
    })
    vi.stubGlobal('fetch', fetchMock)
    render(
      <MemoryRouter>
        <UpcomingCrews />
      </MemoryRouter>,
    )

    expect(await screen.findByRole('heading', { name: '今天進場 1 組' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: '明天進場 2 組' })).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: '撥打給阿明' })[0]).toHaveAttribute('href', 'tel:0912345678')
    expect(screen.getAllByRole('link', { name: /明天進場$/ })).toHaveLength(2)
    expect(screen.queryByRole('link', { name: '用 LINE 提醒阿明明天進場' })).toBeInTheDocument()
  })

  it('flags a crew that asked to reschedule', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-10T02:00:00Z'))
    const reschedule = { requestedAt: '2026-12-09T10:00:00Z', by: '阿明', startsOn: '2026-12-15', endsOn: '2026-12-15', reason: '前一場延誤' }
    const body = [{ ...assignment(1, '水電', '2026-12-11', '2026-12-11'), reschedule }]
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } }))))
    render(
      <MemoryRouter>
        <UpcomingCrews />
      </MemoryRouter>,
    )

    expect(await screen.findByText('師傅要求改期，請到排程處理')).toBeInTheDocument()
  })
})
