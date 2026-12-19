import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import CaseStopDays from './CaseStopDays.tsx'

function jsonResponse(body: unknown) {
  return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })
}

const stops = {
  days: [
    { date: '2026-12-01', reason: 'weather' },
    { date: '2026-12-02', reason: 'weather' },
    { date: '2026-12-03', reason: 'material' },
    { date: '2026-12-15', reason: 'weather' },
  ],
  lastChangeOn: '2026-12-10',
}

const schedule = [{ id: 3, caseId: 7, trade: '泥作', crewName: '', startsOn: '2026-12-01', endsOn: '2026-12-20', laborDays: [{ workOn: '2026-12-15', workers: 2, note: '', reportedBy: '阿明', reportedAt: '', correctedAt: null }] }]

function renderStops(body: unknown, finishOn = '2027-01-31') {
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL) => Promise.resolve(jsonResponse(String(input).endsWith('/stop-days') ? body : schedule))),
  )
  render(
    <MemoryRouter>
      <CaseStopDays caseId={7} finishOn={finishOn} />
    </MemoryRouter>,
  )
}

describe('CaseStopDays', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('separates days already counted from new ones and links to the finish date adjustment', async () => {
    renderStops(stops)
    expect(await screen.findByText('停工 4 天：天候 3、缺料 1')).toBeTruthy()
    expect(screen.getByText('已計入上次調整 3 天／之後新增 1 天')).toBeTruthy()
    const action = screen.getByRole('link', { name: '依停工調整完工日（延 1 天）' })
    expect(action.getAttribute('href')).toBe('/cases/7/edit?adjust=stops')
    expect(await screen.findByText('泥作 2 人出工')).toBeTruthy()
    expect(screen.getAllByText('新增')).toHaveLength(1)
  })

  it('offers no adjustment when every stop day is already counted', async () => {
    renderStops({ ...stops, lastChangeOn: '2026-12-16' })
    expect(await screen.findByText('已計入上次調整 4 天／之後新增 0 天')).toBeTruthy()
    expect(screen.queryByRole('link', { name: /依停工調整完工日/ })).toBeNull()
  })

  it('offers no adjustment without a planned finish date', async () => {
    renderStops({ ...stops, lastChangeOn: '' }, '')
    expect(await screen.findByText('停工 4 天：天候 3、缺料 1')).toBeTruthy()
    expect(screen.queryByRole('link', { name: /依停工調整完工日/ })).toBeNull()
  })
})
