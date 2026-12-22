import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Case, CaseCrewAssignment, DelayRisk } from '../../api/types.ts'
import CaseDelayRisks from './CaseDelayRisks.tsx'

function caseWith(delayRisks?: DelayRisk[]): Case {
  return { id: 7, name: '林宅', clientName: '林先生', startOn: '2026-11-01', finishOn: '2026-12-28', offWeekdays: [0], extraOffDates: [], summary: { delayRisks } } as unknown as Case
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

describe('CaseDelayRisks', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('renders nothing without risks', () => {
    const { container } = render(
      <MemoryRouter>
        <CaseDelayRisks caseData={caseWith()} />
      </MemoryRouter>,
    )
    expect(container).toBeEmptyDOMElement()
  })

  it('lists reasons with finish-date and crew reminder actions', async () => {
    const fetch = vi.fn(() => Promise.resolve(new Response(JSON.stringify({ token: 'tok123', work: { items: [] } }), { headers: { 'Content-Type': 'application/json' } })))
    vi.stubGlobal('fetch', fetch)
    render(
      <MemoryRouter>
        <CaseDelayRisks
          caseData={caseWith([
            { kind: 'finishSoon', finishOn: '2026-12-28', workdaysLeft: 6, unfinished: 2 },
            { kind: 'unreported', assignmentId: 3, trade: '水電', crewName: '阿明', endsOn: '2026-12-18' },
          ])}
        />
      </MemoryRouter>,
    )
    expect(screen.getByRole('region', { name: '可能延誤' })).toHaveAttribute('id', 'delay-risk')
    expect(screen.getByText('完工日 12/28（一） 剩 6 個工作天，還有 2 組工班沒完工')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '調整完工日' })).toBeInTheDocument()
    expect(screen.getByText(/業主連結會顯示排程晚於完工日/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '看這筆排程' })).toHaveAttribute('href', '/cases/7?tab=schedule#schedule-3')
    fireEvent.click(screen.getByRole('button', { name: 'LINE 提醒師傅' }))
    expect(await screen.findByText('提醒師傅回報完工')).toBeInTheDocument()
    expect(fetch).toHaveBeenCalledWith('/api/schedule/3/link', expect.objectContaining({ method: 'POST' }))
    expect(screen.queryByRole('button', { name: 'LINE 提醒師傅' })).not.toBeInTheDocument()
  })

  it('hides the finish-date action when only crews are unreported', () => {
    render(
      <MemoryRouter>
        <CaseDelayRisks caseData={caseWith([{ kind: 'unreported', assignmentId: 3, trade: '水電', endsOn: '2026-12-18' }])} />
      </MemoryRouter>,
    )
    expect(screen.queryByRole('button', { name: '調整完工日' })).not.toBeInTheDocument()
  })

  it('adjusts the finish date inline with a required reason, then offers the client delay notice', async () => {
    const calls: { url: string; init?: RequestInit }[] = []
    const fetch = vi.fn((url: string, init?: RequestInit) => {
      calls.push({ url, init })
      if (url === '/api/cases/7' && init?.method === 'PUT') {
        return Promise.resolve(json({ id: 7 }))
      }
      if (url === '/api/cases/7/finish-changes') {
        return Promise.resolve(json([{ id: 1, caseId: 7, fromOn: '2026-12-28', toOn: '2027-01-12', reason: '磁磚晚到', changedAt: '2026-12-19T02:00:00Z' }]))
      }
      return Promise.resolve(json({}))
    })
    vi.stubGlobal('fetch', fetch)
    const onChanged = vi.fn()
    const assignments = [
      { id: 3, endsOn: '2027-01-12', doneAt: null },
      { id: 4, endsOn: '2027-01-20', doneAt: '2026-12-18T02:00:00Z' },
    ] as unknown as CaseCrewAssignment[]
    render(
      <MemoryRouter>
        <CaseDelayRisks caseData={caseWith([{ kind: 'afterFinish', assignmentId: 3, trade: '泥作', endsOn: '2027-01-12', finishOn: '2026-12-28' }])} assignments={assignments} onChanged={onChanged} />
      </MemoryRouter>,
    )
    fireEvent.click(screen.getByRole('button', { name: '調整完工日' }))
    const date = screen.getByLabelText(/^新的完工日/)
    expect(date).toHaveValue('2027-01-12')
    expect(screen.getByText(/已帶入最後一組工班結束日/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '儲存完工日' }))
    expect(await screen.findByText('請寫調整原因，會記進工期調整紀錄')).toBeInTheDocument()
    expect(calls).toHaveLength(0)

    fireEvent.change(screen.getByLabelText(/^調整原因（必填）/), { target: { value: ' 磁磚晚到 ' } })
    fireEvent.click(screen.getByRole('button', { name: '儲存完工日' }))
    expect(await screen.findByRole('button', { name: '傳延期說明給業主' })).toBeInTheDocument()
    const put = calls.find((call) => call.init?.method === 'PUT')
    const body = JSON.parse(String(put?.init?.body))
    expect(body).toMatchObject({ finishOn: '2027-01-12', finishChangeReason: '磁磚晚到', name: '林宅' })
    expect(body).not.toHaveProperty('summary')
    expect(body).not.toHaveProperty('id')
    expect(onChanged).toHaveBeenCalled()
    expect(screen.getByText(/預計完工已改到/)).toBeInTheDocument()
  })

  it('keeps the saved notice when the risks clear after the new date', async () => {
    vi.stubGlobal('fetch', vi.fn((url: string) => Promise.resolve(json(url.endsWith('/finish-changes') ? [{ id: 1, caseId: 7, fromOn: '2026-12-28', toOn: '2027-01-05', reason: '追加', changedAt: '' }] : { id: 7 }))))
    const risk: DelayRisk = { kind: 'finishSoon', finishOn: '2026-12-28', workdaysLeft: 3, unfinished: 1 }
    const { rerender } = render(
      <MemoryRouter>
        <CaseDelayRisks caseData={caseWith([risk])} assignments={[]} />
      </MemoryRouter>,
    )
    fireEvent.click(screen.getByRole('button', { name: '調整完工日' }))
    expect(screen.getByLabelText(/^新的完工日/)).toHaveValue('2026-12-28')
    fireEvent.click(screen.getByRole('button', { name: '儲存完工日' }))
    expect(await screen.findByText('和原本的完工日一樣，請選新的日期')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText(/^新的完工日/), { target: { value: '2027-01-05' } })
    fireEvent.change(screen.getByLabelText(/^調整原因（必填）/), { target: { value: '追加' } })
    fireEvent.click(screen.getByRole('button', { name: '儲存完工日' }))
    await screen.findByRole('button', { name: '傳延期說明給業主' })
    rerender(
      <MemoryRouter>
        <CaseDelayRisks caseData={{ ...caseWith([]), finishOn: '2027-01-05' }} assignments={[]} />
      </MemoryRouter>,
    )
    expect(screen.getByRole('button', { name: '傳延期說明給業主' })).toBeInTheDocument()
  })

  it('scrolls to the block when opened from the home task', () => {
    const scrollIntoView = vi.fn()
    Element.prototype.scrollIntoView = scrollIntoView
    render(
      <MemoryRouter initialEntries={['/cases/7?tab=schedule#delay-risk']}>
        <CaseDelayRisks caseData={caseWith([{ kind: 'unreported', assignmentId: 3, trade: '水電', endsOn: '2026-12-18' }])} />
      </MemoryRouter>,
    )
    expect(scrollIntoView).toHaveBeenCalledWith(expect.objectContaining({ block: 'start' }))
  })
})
