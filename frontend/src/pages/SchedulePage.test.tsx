import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CrewAssignment } from '../api/types.ts'
import SchedulePage from './SchedulePage.tsx'

function assignment(id: number, trade: string, startsOn: string, endsOn: string, caseName = '王宅'): CrewAssignment {
  return { id, caseId: id, caseName, caseAddress: '', siteRules: '', trade, crewName: '', crewPhone: '', startsOn, endsOn, note: '', confirmedAt: null, confirmedBy: '', doneAt: null, doneBy: '', doneNote: '', unfinished: [], photoIds: [], reschedule: null, agreedPay: null, sundayWork: false, claimedPay: 0 }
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
    expect(await screen.findByRole('heading', { name: '12/12（六）' })).toBeInTheDocument()
    expect(screen.getByText('業主到場：選材')).toBeInTheDocument()
    expect(screen.getByText('陳宅・12/12（六） 10:00・建材行')).toBeInTheDocument()
    expect(urls[0]).toContain('from=2026-12-10&to=2026-12-23')
    fireEvent.click(screen.getByRole('button', { name: '後兩週 ›' }))
    await vi.waitFor(() => expect(urls.at(-1)).toContain('from=2026-12-24&to=2027-01-06'))
  })

  it('marks the completion day, drops later days and shows case off days as not workable', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-21T02:00:00Z'))
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const ming = { ...assignment(1, '水電', '2026-12-21', '2026-12-28'), crewName: '阿明', doneAt: '2026-12-23T02:00:00Z' }
        const offDays = [
          { date: '2026-12-25', reason: '行憲紀念日' },
          { date: '2026-12-27', reason: '週日' },
        ]
        const body = String(input).includes('/appointments?') ? [] : [ming, { ...assignment(2, '木作', '2026-12-25', '2026-12-29', '林宅'), offDays }]
        return Promise.resolve(new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } }))
      }),
    )
    render(
      <MemoryRouter>
        <SchedulePage />
      </MemoryRouter>,
    )

    const doneDay = await screen.findByRole('region', { name: '12/23（三）' })
    expect(doneDay).toHaveTextContent('水電・阿明')
    expect(doneDay).toHaveTextContent('已完工')
    expect(screen.getByRole('region', { name: '明天 12/22（二）' })).not.toHaveTextContent('已完工')
    expect(screen.queryByRole('region', { name: '12/24（四）' })).not.toBeInTheDocument()
    expect(screen.getByRole('region', { name: '12/26（六）' })).toHaveTextContent('木作')
    const holiday = screen.getByRole('region', { name: '12/25（五）' })
    expect(holiday).toHaveTextContent('不能施工：林宅（行憲紀念日）')
    expect(holiday).not.toHaveTextContent('木作')
    const sunday = screen.getByRole('region', { name: '12/27（日）' })
    expect(sunday).toHaveTextContent('不能施工：林宅（週日）')
    expect(sunday).not.toHaveTextContent('木作')
    expect(sunday).not.toHaveTextContent('組')
    expect(screen.getByRole('region', { name: '12/28（一）' })).not.toHaveTextContent('水電')
  })

  it('starts at today even when no crew comes today', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-21T02:00:00Z'))
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) =>
        Promise.resolve(new Response(JSON.stringify(String(input).includes('/appointments?') ? [] : [assignment(1, '水電', '2026-12-23', '2026-12-23')]), { headers: { 'Content-Type': 'application/json' } })),
      ),
    )
    render(
      <MemoryRouter>
        <SchedulePage />
      </MemoryRouter>,
    )
    expect(await screen.findByRole('link', { name: /水電/ })).toHaveAttribute('href', '/cases/1?tab=schedule#schedule-1')
    expect(screen.getAllByRole('region').map((day) => day.textContent)).toEqual(['今天 12/21（一） 沒有排工班', expect.stringContaining('12/23（三）')])
  })
})
