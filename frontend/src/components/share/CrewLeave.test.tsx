import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ShareCrew, ShareLeave, ShareView } from '../../api/types.ts'
import CrewScheduleLabor from './CrewScheduleLabor.tsx'
import CrewView from './CrewView.tsx'

const today = '2026-12-15'
const leave: ShareLeave = { lines: ['水龍頭關緊', '垃圾帶走'], lastLines: ['大門鎖好'], seen: 'abc123' }
const answer = { by: '阿德', at: '2026-12-15T09:20:00Z', last: false }

const crew: ShareCrew = {
  trade: '泥作', crewName: '阿德', startsOn: '2026-12-14', endsOn: '2026-12-18', note: '', siteRules: '', confirmedAt: '2026-12-10T02:00:00Z', confirmedBy: '阿德', doneAt: null, doneBy: '', doneNote: '',
  unfinished: [], photoIds: [], drawings: [], reschedule: null, neighbors: [], work: { hasConfirmedQuote: false, items: [] }, leave,
  labor: { dayRate: 2800, claimed: 0, days: [{ workOn: today, workers: 2, note: '' }], ack: null } as unknown as ShareCrew['labor'],
}

let sent: { url: string; body: unknown }[]

const mainButtons = () => [...document.querySelectorAll('.button--primary')].filter((button) => !button.closest('details')).map((button) => button.textContent)

function show(shown: ShareCrew) {
  const onUpdated = vi.fn()
  render(<CrewView token="t" crew={shown} address="台北市" onUpdated={onUpdated} />)
  return onUpdated
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-15T09:00:00Z') })
  localStorage.clear()
  sent = []
  const view: ShareView = { kind: 'crew', case: { name: '林宅', address: '', clientName: '' }, crew: { ...crew, leave: { ...leave, answer } } }
  vi.stubGlobal('fetch', vi.fn((url: string, init?: RequestInit) => {
    sent.push({ url: String(url), body: JSON.parse(String(init?.body)) })
    return Promise.resolve(new Response(JSON.stringify(view), { status: 200, headers: { 'Content-Type': 'application/json' } }))
  }))
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('CrewLeave', () => {
  it('is the one main action after the labor report and answers with one tap', async () => {
    const onUpdated = show({ ...crew, leave: { ...leave, alone: true } })
    const card = screen.getByRole('region', { name: '離開前看一眼' })
    expect(within(card).getAllByRole('listitem').map((line) => line.textContent)).toEqual(['水龍頭關緊', '垃圾帶走', '大門鎖好'])
    expect(within(card).getAllByRole('button')).toHaveLength(1)
    expect(mainButtons()).toEqual(['都好了'])
    expect(screen.getByRole('button', { name: '做完了，回報完工' })).toHaveClass('button--secondary')
    fireEvent.click(within(card).getByRole('button', { name: '都好了' }))
    await waitFor(() => expect(onUpdated).toHaveBeenCalled())
    expect(sent).toEqual([{ url: '/api/share/t/leave', body: { name: '阿德', last: true, seen: 'abc123' } }])
  })

  it('asks about the door only from whoever says to be the last one', async () => {
    const onUpdated = show(crew)
    fireEvent.click(screen.getByRole('button', { name: '都好了，還有人在' }))
    await waitFor(() => expect(onUpdated).toHaveBeenCalled())
    expect(screen.getByText('最後離開的人還要：')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '都好了，我最後走' }))
    await waitFor(() => expect(sent.map(({ body }) => (body as { last: boolean }).last)).toEqual([false, true]))
  })

  it('gives the main action back once answered, and the last one can still say so later', () => {
    show({ ...crew, endsOn: '2026-12-15', leave: { ...leave, answer } })
    expect(screen.getByText('✓ 17:20 阿德離開前看過，都好了')).toBeVisible()
    expect(screen.getByRole('button', { name: '做完了，回報完工' })).toHaveClass('button--primary')
    expect(screen.getByRole('button', { name: '後來是我最後走，大門鎖好' })).toBeEnabled()
  })

  it('is there every afternoon for a crew paid for the whole job, without taking over the main action', async () => {
    const onUpdated = show({ ...crew, labor: null })
    const fold = screen.getByRole('region', { name: '離開前看一眼' })
    expect(fold.querySelector('details')).not.toHaveAttribute('open')
    expect(mainButtons()).toEqual([])
    fireEvent.click(within(fold).getByText('都好了，我最後走'))
    await waitFor(() => expect(onUpdated).toHaveBeenCalled())
    expect(sent[0].body).toEqual({ name: '阿德', last: true, seen: 'abc123' })
  })

  it('stays away in the morning for a crew paid for the whole job', () => {
    vi.setSystemTime(new Date('2026-12-15T00:30:00Z'))
    show({ ...crew, labor: null })
    expect(screen.queryByText(/離開/)).toBeNull()
  })

  it('only reminds in the morning, so the answer is not given before the work', () => {
    vi.setSystemTime(new Date('2026-12-15T00:30:00Z'))
    show({ ...crew, endsOn: '2026-12-15' })
    expect(screen.getByText('離開工地前，請再打開這一頁看一下水、電、門。')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: '離開前看一眼' })).toBeNull()
    expect(screen.getByRole('button', { name: '做完了，回報完工' })).toHaveClass('button--primary')
  })

  it('comes first after reporting the whole job done, whatever the time', () => {
    vi.setSystemTime(new Date('2026-12-15T02:00:00Z'))
    show({ ...crew, doneAt: '2026-12-15T01:50:00Z', doneBy: '阿德' })
    const card = screen.getByRole('region', { name: '離開前看一眼' })
    expect(card.compareDocumentPosition(screen.getByText(/已於 .* 回報完工$/)) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('folds to one line above the main action once the job is done, and opens by itself when nothing else is left to do', async () => {
    const done = { ...crew, labor: null, doneAt: '2026-12-15T01:50:00Z', doneBy: '阿德', pay: { agreed: 60000, claimed: 0, direct: 0, ack: null, recorded: 0, paid: 0 } } as unknown as ShareCrew
    const { rerender } = render(<CrewView token="t" crew={done} address="台北市" onUpdated={vi.fn()} />)
    const fold = screen.getByRole('region', { name: '離開前看一眼' })
    expect(fold.querySelector('details')).not.toHaveAttribute('open')
    expect(fold).toHaveTextContent('還沒看')
    expect(fold.compareDocumentPosition(screen.getByRole('button', { name: /^請款/ })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    fireEvent.click(within(fold).getByText('都好了，我最後走'))
    await waitFor(() => expect(sent).toHaveLength(1))

    rerender(<CrewView token="t" crew={{ ...done, pay: { ...done.pay, claimed: 60000 } as ShareCrew['pay'] }} address="台北市" onUpdated={vi.fn()} />)
    expect(screen.getByRole('region', { name: '離開前看一眼' }).querySelector('details')).toBeNull()
    expect(mainButtons()).toEqual(['都好了，還有人在'])
  })

  it('is absent when there is nothing to ask', () => {
    show({ ...crew, leave: undefined })
    expect(screen.queryByText(/離開/)).toBeNull()
  })

  it('asks on my schedule after the day is reported there', async () => {
    const onLeave = vi.fn(() => Promise.resolve())
    render(<CrewScheduleLabor labor={{ todayWorkers: 2, designerSet: false, leave }} crewName="阿德" onReport={vi.fn()} onLeave={onLeave} />)
    expect(mainButtons()).toEqual(['都好了，還有人在'])
    fireEvent.click(screen.getByRole('button', { name: '都好了，我最後走' }))
    await waitFor(() => expect(onLeave).toHaveBeenCalledWith(true, 'abc123'))
  })
})
