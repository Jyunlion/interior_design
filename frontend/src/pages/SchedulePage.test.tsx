import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CrewAssignment } from '../api/types.ts'
import SchedulePage from './SchedulePage.tsx'

function assignment(id: number, trade: string, startsOn: string, endsOn: string, caseName = '王宅'): CrewAssignment {
  return { id, caseId: id, caseName, caseAddress: '', siteRules: '', trade, crewName: '', crewPhone: '', startsOn, endsOn, note: '', confirmedAt: null, confirmedBy: '', doneAt: null, doneBy: '', doneNote: '', unfinished: [], photoIds: [], reschedule: null, agreedPay: null, claimedPay: 0 }
}

describe('SchedulePage', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('lists crews per day for two weeks across cases', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-10T02:00:00Z'))
    const urls: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        urls.push(String(input))
        const visit = { id: 5, caseId: 3, caseName: '陳宅', startsOn: '2026-12-12', startsAt: '10:00', title: '選材', place: '建材行', note: '', createdAt: '' }
        const body = String(input).includes('/appointments?') ? [visit] : [assignment(1, '水電', '2026-12-10', '2026-12-11'), assignment(2, '泥作', '2026-12-15', '2026-12-15', '林宅')]
        return Promise.resolve(new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } }))
      }),
    )
    render(
      <MemoryRouter>
        <SchedulePage />
      </MemoryRouter>,
    )

    expect(await screen.findByRole('heading', { name: '今天 12/10（四） 1 組' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: '明天 12/11（五） 1 組' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: '12/15（二） 1 組' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: '12/12（六）' })).toBeInTheDocument()
    expect(screen.getByText('業主到場：選材')).toBeInTheDocument()
    expect(screen.getByText('陳宅・12/12（六） 10:00・建材行')).toBeInTheDocument()
    expect(urls[0]).toContain('from=2026-12-10&to=2026-12-23')
    fireEvent.click(screen.getByRole('button', { name: '後兩週 ›' }))
    await vi.waitFor(() => expect(urls.at(-1)).toContain('from=2026-12-24&to=2027-01-06'))
  })
})
