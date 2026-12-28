import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { DesignBoard } from '../api/types.ts'
import DesignBoardPage from './DesignBoardPage.tsx'

const caseOf = (id: number, name: string) => ({ id, name, clientName: '林小姐', acceptedAt: null, archivedAt: null, finishOn: '', warranty: null, summary: {} })

const board = {
  cases: [
    { case: caseOf(1, '急宅'), group: 'holds_up', waitingFor: 'designer', days: 3, idle: true, startOn: '2027-01-11', deadline: { kind: 'start', on: '2027-01-11' }, holdUp: { kind: 'design', startOn: '2027-01-11', readyOn: '2027-01-27' } },
    {
      case: caseOf(2, '等宅'), group: 'client', waitingFor: 'client', days: 8, waitingCount: 1,
      waiting: { kind: 'needs', targetId: 2, title: '需求清單', token: 'abc', overdue: false, waitingDays: 8, since: '2026-12-20T02:00:00Z', lastRemindedAt: '2026-12-22T02:00:00Z', remindCount: 1 },
    },
  ],
} as unknown as DesignBoard

function show(answer: (url: string) => Response) {
  const fetchMock = vi.fn((url: string, _init?: RequestInit) => Promise.resolve(answer(url)))
  vi.stubGlobal('fetch', fetchMock)
  render(
    <MemoryRouter initialEntries={[{ pathname: '/design-board', state: { back: '/intakes' } }]}>
      <DesignBoardPage />
    </MemoryRouter>,
  )
  return fetchMock
}

describe('DesignBoardPage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('puts cases that hold up the start first, and records a LINE reminder', async () => {
    const fetchMock = show(() => Response.json(board))
    const held = within(await screen.findByRole('region', { name: '會拖到開工' }))
    expect(held.getByRole('link', { name: /1\/11 要開工，照一般進度 1\/27 才做完/ })).toHaveAttribute('href', '/cases/1?tab=design-steps')
    expect(screen.getAllByRole('region').map((region) => region.getAttribute('aria-label'))).toEqual(['會拖到開工', '等業主'])
    expect(screen.getByRole('link', { name: '返回' })).toHaveAttribute('href', '/intakes')

    const waiting = within(screen.getByRole('region', { name: '等業主' }))
    expect(waiting.getByRole('link', { name: /等宅.*等業主確認需求清單/ })).toHaveAttribute('href', '/cases/2/needs')
    expect(waiting.getByText('上次提醒 12/22・共 1 次')).toBeInTheDocument()
    const loads = () => fetchMock.mock.calls.filter(([url]) => url === '/api/design-board').length
    fireEvent.click(waiting.getByRole('link', { name: 'LINE 提醒業主：等宅' }))
    await waitFor(() => expect(loads()).toBe(2))
    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST').map(([url]) => url)).toEqual(['/api/cases/2/needs/reminded'])
  })

  it('says so when nothing is in design, and offers a retry when it cannot load', async () => {
    show(() => Response.json({ cases: [] }))
    expect(await screen.findByText(/沒有設計中的案件/)).toBeInTheDocument()
    cleanup()
    show(() => Response.json({ error: '伺服器忙碌' }, { status: 500 }))
    expect(await screen.findByText(/設計中的案件沒載入/)).toBeInTheDocument()
  })
})
