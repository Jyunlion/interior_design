import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Workload } from '../api/types.ts'
import HalfYearPage from './HalfYearPage.tsx'

const workload: Workload = {
  today: '2026-12-26',
  rows: [
    { kind: 'case', id: 1, name: '王宅', stage: 'build', buildFrom: '2026-12-01', buildTo: '2027-02-14' },
    { kind: 'case', id: 2, name: '周宅', stage: 'build' },
    { kind: 'intake', id: 3, name: '林小姐', stage: 'lead' },
  ],
  habits: { costPercent: 80, costCases: 0, weeks: 12, weekCases: 0, installments: [], installmentCases: 0, materialPermille: 0, crewPaid: [], materialPaid: [], paidCases: 0 },
}

function show(answer: () => Response, path = '/schedule/half-year') {
  const fetchMock = vi.fn((_url: string, _init?: RequestInit) => Promise.resolve(answer()))
  vi.stubGlobal('fetch', fetchMock)
  render(
    <MemoryRouter initialEntries={[path]}>
      <HalfYearPage />
    </MemoryRouter>,
  )
  return fetchMock
}

const caseRow = (name: string) => within(screen.getByRole('link', { name }).closest('li') as HTMLElement)

describe('HalfYearPage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('counts the cases a month and places a client by the month picked, without saving it', async () => {
    const fetchMock = show(() => Response.json(workload), '/schedule/half-year?lead=intake-3')
    expect(await screen.findByText('12 月到 2 月最滿，同時 1 案。')).toBeInTheDocument()
    expect(caseRow('周宅').getByRole('link', { name: '填開工日 ›' })).toHaveAttribute('href', '/cases/2/edit?return=%2Fschedule%2Fhalf-year#case-dates')
    expect(screen.getByRole('link', { name: '返回' })).toHaveAttribute('href', '/intakes?open=3')
    expect(caseRow('林小姐').getByRole('link', { name: '現金撐得住嗎 ›' })).toHaveAttribute('href', '/money/cash-flow?try=intake-3')

    const february = within(caseRow('林小姐').getByRole('group', { name: '林小姐想幾月開工' })).getByRole('button', { name: '2 月' })
    expect(february).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(february)
    expect(february).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText(/洽談中的都接的話，2 月同時 2 案/)).toBeInTheDocument()
    expect(within(screen.getByRole('list', { name: '每個月同時幾案' })).getAllByRole('listitem')[2]).toHaveTextContent('2 月1 案最多 2')
    fireEvent.click(february)
    expect(february).toHaveAttribute('aria-pressed', 'false')
    expect(screen.queryByText(/洽談中的都接的話/)).not.toBeInTheDocument()
    expect(fetchMock.mock.calls.every(([, init]) => (init?.method ?? 'GET') === 'GET')).toBe(true)
  })

  it('says so when there is nothing to place, and offers a retry when it cannot load', async () => {
    show(() => Response.json({ ...workload, rows: [] }))
    expect(await screen.findByText(/還沒有進行中的案子/)).toBeInTheDocument()
    cleanup()
    show(() => Response.json({ error: '伺服器忙碌' }, { status: 500 }))
    expect(await screen.findByText(/接下來半年的案子沒載入/)).toBeInTheDocument()
  })
})
