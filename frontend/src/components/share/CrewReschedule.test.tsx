import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ShareCrew } from '../../api/types.ts'
import CrewView from './CrewView.tsx'

const crew: ShareCrew = {
  trade: '泥作', crewName: '阿明', startsOn: '2026-12-14', endsOn: '2026-12-16', note: '', siteRules: '', confirmedAt: null, confirmedBy: '',
  doneAt: null, doneBy: '', doneNote: '', unfinished: [], photoIds: [], drawings: [], reschedule: null, neighbors: [], work: { hasConfirmedQuote: false, items: [] },
}

describe('a visit past its last day', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-18T02:00:00Z') })
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('leads with reporting done, and asks for more days by the finish date only', async () => {
    const bodies: unknown[] = []
    const fetchMock = vi.fn((_url: string, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)))
      return Promise.resolve(new Response(JSON.stringify({ kind: 'crew', crew }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
    })
    vi.stubGlobal('fetch', fetchMock)
    render(<CrewView token="abc" crew={crew} address="" onUpdated={() => {}} />)
    expect(screen.queryByRole('button', { name: '可以進場，確認' })).toBeNull()
    expect(screen.getByText('日期過了，還沒回報完工')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '做完了，回報完工' })).toHaveClass('button--primary')
    fireEvent.click(screen.getByRole('button', { name: '還沒做完，要多幾天' }))
    const form = within(screen.getByRole('form', { name: '還沒做完，要多幾天' }))
    expect(form.queryByLabelText('可以進場的日期')).toBeNull()
    expect(form.getByText('從今天 12/18（五）算起')).toBeInTheDocument()
    fireEvent.click(form.getByRole('button', { name: '晚 2 天 12/20（日）' }))
    expect(form.getByLabelText('哪一天做得完')).toHaveValue('2026-12-20')
    fireEvent.change(form.getByLabelText('哪一天做得完'), { target: { value: '' } })
    fireEvent.click(form.getByRole('button', { name: '材料未到' }))
    fireEvent.click(form.getByRole('button', { name: '送出改期需求' }))
    expect(form.getByText('請選哪一天做得完')).toBeInTheDocument()
    fireEvent.change(form.getByLabelText('哪一天做得完'), { target: { value: '2026-12-21' } })
    fireEvent.click(form.getByRole('button', { name: '送出改期需求' }))
    await waitFor(() => expect(bodies).toEqual([{ name: '阿明', startsOn: '2026-12-14', endsOn: '2026-12-21', reason: '材料未到' }]))
  })
})

describe('asking for a day nobody can work', () => {
  const onSite: ShareCrew = { ...crew, workCalendar: { offWeekdays: [0], offDates: [] } }
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-10T02:00:00Z') })
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('says so and moves to the next working day with one tap', async () => {
    const bodies: unknown[] = []
    vi.stubGlobal('fetch', vi.fn((_url: string, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)))
      return Promise.resolve(new Response(JSON.stringify({ kind: 'crew', crew: onSite }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
    }))
    render(<CrewView token="abc" crew={onSite} address="" onUpdated={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: '無法如期進場' }))
    const form = within(screen.getByRole('form', { name: '無法如期進場' }))
    fireEvent.change(form.getByLabelText('可以進場的日期'), { target: { value: '2026-12-20' } })
    fireEvent.change(form.getByLabelText('完成日（選填）'), { target: { value: '2026-12-20' } })
    expect(form.getByText('12/20（日）不能施工，最近可以進場的是 12/21（一）。')).toBeInTheDocument()
    fireEvent.click(form.getByRole('button', { name: '材料未到' }))
    fireEvent.click(form.getByRole('button', { name: '送出改期需求' }))
    expect(form.getByText('這段期間都不能施工，請改選可以施工的日子')).toBeInTheDocument()
    fireEvent.click(form.getByRole('button', { name: '進場日改成 12/21（一）' }))
    expect(form.queryByText(/最近可以進場/)).toBeNull()
    fireEvent.click(form.getByRole('button', { name: '送出改期需求' }))
    await waitFor(() => expect(bodies).toEqual([{ name: '阿明', startsOn: '2026-12-21', endsOn: '', reason: '材料未到' }]))
  })

  it('moves the entry day with one tap, over days nobody can work', async () => {
    const bodies: unknown[] = []
    vi.stubGlobal('fetch', vi.fn((_url: string, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)))
      return Promise.resolve(Response.json({ kind: 'crew', crew: onSite }))
    }))
    render(<CrewView token="abc" crew={{ ...onSite, startsOn: '2026-12-17', endsOn: '2026-12-18' }} address="" onUpdated={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: '無法如期進場' }))
    const form = within(screen.getByRole('form', { name: '無法如期進場' }))
    const days = within(form.getByRole('group', { name: '快速選日期' }))
    expect(days.getByText('原訂 12/17（四），改到')).toBeInTheDocument()
    expect(days.getAllByRole('button').map((button) => button.textContent)).toEqual(['晚 1 天 12/18（五）', '晚 2 天 12/19（六）', '晚 3 天 12/21（一）'])
    fireEvent.click(days.getByRole('button', { name: '晚 3 天 12/21（一）' }))
    expect(form.getByLabelText('可以進場的日期')).toHaveValue('2026-12-21')
    fireEvent.click(form.getByRole('button', { name: '材料未到' }))
    fireEvent.click(form.getByRole('button', { name: '送出改期需求' }))
    await waitFor(() => expect(bodies).toEqual([{ name: '阿明', startsOn: '2026-12-21', endsOn: '', reason: '材料未到' }]))
  })

  it('answers a mistyped far year with the last day that can be asked for', () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    render(<CrewView token="abc" crew={onSite} address="" onUpdated={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: '無法如期進場' }))
    const form = within(screen.getByRole('form', { name: '無法如期進場' }))
    fireEvent.click(form.getByRole('button', { name: '材料未到' }))
    fireEvent.change(form.getByLabelText('可以進場的日期'), { target: { value: '9999-12-31' } })
    fireEvent.submit(screen.getByRole('form', { name: '無法如期進場' }))
    expect(form.getByText('日期最晚只能選到 2027/12/16，請再確認年份')).toBeInTheDocument()
    fireEvent.change(form.getByLabelText('可以進場的日期'), { target: { value: '2026-12-21' } })
    fireEvent.change(form.getByLabelText('完成日（選填）'), { target: { value: '9999-12-31' } })
    fireEvent.submit(screen.getByRole('form', { name: '無法如期進場' }))
    expect(form.getByText('日期最晚只能選到 2027/12/16，請再確認年份')).toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('tells the crew which day the request starts from', () => {
    const reschedule = { requestedAt: '2026-12-10T02:00:00Z', by: '阿明', startsOn: '2026-12-21', endsOn: '2026-12-22', reason: '材料未到', pickedStartsOn: '2026-12-20' }
    render(<CrewView token="abc" crew={{ ...onSite, reschedule }} address="" onUpdated={() => {}} />)
    expect(screen.getByText('你選的 12/20（日）不能施工，改從 12/21（一）進場。')).toBeInTheDocument()
  })
})
