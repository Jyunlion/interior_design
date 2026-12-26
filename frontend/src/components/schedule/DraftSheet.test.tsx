import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Case, CrewAssignmentInput } from '../../api/types.ts'
import ScheduleTab from '../case/ScheduleTab.tsx'

vi.mock('../case/ClientAppointments.tsx', () => ({ default: () => null }))

const caseData = { id: 7, name: '陳宅', startOn: '', finishOn: '2027-01-01', acceptedAt: null, archivedAt: null, unscheduledTrades: ['拆除', '水電', '木作'], workCalendar: { offWeekdays: [0], offDates: [{ date: '2026-12-25', reason: '行憲紀念日' }] }, summary: {} } as unknown as Case
const trades = [
  { trade: '拆除', days: 2, pastWorks: 0, crews: [] },
  { trade: '水電', days: 3, pastWorks: 3, crews: [{ name: '阿明', phone: '0912345678', cases: 3 }, { name: '阿電', phone: '', cases: 1 }] },
  { trade: '木作', days: 4, pastWorks: 0, crews: [] },
]
const json = (body: unknown, status = 200) => Promise.resolve(new Response(status === 204 ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }))

describe('a schedule drafted from the quote', () => {
  let created: CrewAssignmentInput[]
  let removed: string[]
  let onChanged: ReturnType<typeof vi.fn<() => void>>

  beforeEach(() => {
    created = []
    removed = []
    onChanged = vi.fn<() => void>()
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-21T02:00:00Z'))
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (url.includes('/schedule-draft')) {
          if (init?.method === 'POST') {
            created = (JSON.parse(String(init.body)) as { visits: CrewAssignmentInput[] }).visits
            return json({ key: 'd1', visits: created.length }, 201)
          }
          if (init?.method === 'DELETE') {
            removed.push(url)
            created = []
            return json(null, 204)
          }
          return json({ trades })
        }
        if (url.endsWith('/cases/7/schedule')) {
          return json(created.map((visit, index) => ({ ...visit, id: index + 1, caseId: 7, caseName: '陳宅', confirmedAt: null, doneAt: null, reschedule: null, unfinished: [], photoIds: [], claimedPay: 0, nextTrade: null, draftKey: 'd1' })))
        }
        if (url.endsWith('/cases/7/move-in')) {
          return json({ shown: false, items: [], progressToken: '' })
        }
        if (url.includes('/schedule?from=')) {
          return json([{ id: 90, caseId: 9, caseName: '林宅', trade: '水電', crewName: '阿明', startsOn: '2026-12-28', endsOn: '2026-12-28', doneAt: null, reschedule: null }])
        }
        return json([])
      }),
    )
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  async function openDraft() {
    render(
      <MemoryRouter>
        <ScheduleTab caseData={caseData} onChanged={onChanged} />
      </MemoryRouter>,
    )
    fireEvent.click(await screen.findByRole('button', { name: '依報價排初稿' }))
    const sheet = within(await screen.findByRole('dialog', { name: '依報價排初稿' }))
    await sheet.findByRole('list', { name: '工種和日期' })
    return sheet
  }

  it('changes days, order, overlap and crew before anything is stored, and says whether it fits', async () => {
    const sheet = await openDraft()
    const rowOf = (trade: string) => within(sheet.getByRole('listitem', { name: trade })).getAllByRole('button')[0]
    const datesOf = (trade: string) => rowOf(trade).textContent
    expect(sheet.getByLabelText('第一組進場')).toHaveValue('2026-12-22')
    expect(datesOf('水電')).toBe('水電・阿明▾12/24～12/28')
    expect(await sheet.findByText('撞期：阿明那幾天也排在林宅')).toBeInTheDocument()
    expect(sheet.getByRole('status', { name: '做到哪一天' })).toHaveTextContent('做到 1/1（五）共 9 個工作天來得及，預計完工 1/1（五）')

    fireEvent.click(sheet.getByRole('button', { name: '木作多一天' }))
    expect(sheet.getByRole('status', { name: '做到哪一天' })).toHaveTextContent('做到 1/2（六）共 10 個工作天比預計完工 1/1（五）晚 1 個工作天')
    fireEvent.click(rowOf('木作'))
    fireEvent.click(sheet.getByRole('button', { name: '木作多重疊一天' }))
    expect(datesOf('木作')).toBe('木作▴12/28～1/1')
    fireEvent.click(rowOf('水電'))
    expect(sheet.getByText('12/24（四）～12/28（一），天數照你過去 3 案')).toBeInTheDocument()
    fireEvent.change(sheet.getByLabelText('師傅'), { target: { value: '' } })
    expect(sheet.queryByText(/^撞期/)).not.toBeInTheDocument()
    fireEvent.click(sheet.getByRole('button', { name: '水電上移' }))
    expect(within(sheet.getByRole('list', { name: '工種和日期' })).getAllByRole('listitem').map((row) => row.getAttribute('aria-label'))).toEqual(['水電', '拆除', '木作'])
    fireEvent.click(sheet.getByRole('button', { name: '水電這次不排' }))
    expect(sheet.getByRole('button', { name: '排進 2 組' })).toBeInTheDocument()
    fireEvent.click(sheet.getByRole('button', { name: '水電排回來' }))
    expect(created).toEqual([])
  })

  it('creates everything at once and takes it back in one step', async () => {
    const sheet = await openDraft()
    await waitFor(() => expect(sheet.getByRole('button', { name: '排進 3 組' })).toBeEnabled())
    fireEvent.click(sheet.getByRole('button', { name: '排進 3 組' }))
    expect(await screen.findByText('✓ 已排進 3 組，師傅都還沒收到')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(created.map(({ trade, crewName, crewPhone, startsOn, endsOn }) => [trade, crewName, crewPhone, startsOn, endsOn])).toEqual([
      ['拆除', '', '', '2026-12-22', '2026-12-23'],
      ['水電', '阿明', '0912345678', '2026-12-24', '2026-12-28'],
      ['木作', '', '', '2026-12-29', '2027-01-01'],
    ])
    expect(onChanged).toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: '復原' }))
    expect(await screen.findByText(/^還沒有排程/)).toBeInTheDocument()
    expect(removed).toEqual([expect.stringMatching(/\/cases\/7\/schedule-draft\/d1$/)])
  })

  it('still offers to delete the whole draft later, after asking', async () => {
    created = [{ trade: '拆除', crewName: '', crewPhone: '', startsOn: '2026-12-22', endsOn: '2026-12-23', note: '', agreedPay: null, dayRate: null, sundayWork: false }]
    render(
      <MemoryRouter>
        <ScheduleTab caseData={{ ...caseData, unscheduledTrades: [] }} />
      </MemoryRouter>,
    )
    expect(await screen.findByText('初稿 1 組，師傅都還沒收到')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '依報價排初稿' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '整份刪除' }))
    fireEvent.click(within(screen.getByRole('alertdialog', { name: '刪除初稿的 1 組排程' })).getByRole('button', { name: '確定刪除' }))
    await waitFor(() => expect(removed).toHaveLength(1))
  })
})
