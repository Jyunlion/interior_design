import { fireEvent, render, screen, within } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ShareCrew, ShareView } from '../../api/types.ts'
import { handoffTitle } from '../../lib/crewHandoff.ts'
import CrewHandoffs from './CrewHandoffs.tsx'
import CrewView from './CrewView.tsx'

const base: ShareCrew = {
  trade: '木作',
  crewName: '阿木',
  startsOn: '2026-12-01',
  endsOn: '2026-12-05',
  note: '',
  siteRules: '',
  confirmedAt: '2026-12-18T02:00:00Z',
  confirmedBy: '阿木',
  doneAt: null,
  doneBy: '',
  doneNote: '',
  unfinished: [],
  photoIds: [],
  drawings: [],
  reschedule: null,
  neighbors: [],
  work: { hasConfirmedQuote: false, items: [] },
}

function Harness() {
  const [crew, setCrew] = useState(base)
  return <CrewView token="abc" crew={crew} address="" onUpdated={(view) => view.crew && setCrew(view.crew)} />
}

describe('CrewHandoffs', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-01T02:00:00Z') })
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('titles each card with trade, crew name and finish day', () => {
    expect(handoffTitle({ trade: '水電', crewName: '阿水', doneOn: '2026-12-20' })).toBe('上一個工種留言：水電（阿水）・12/20')
    expect(handoffTitle({ trade: '泥作', crewName: '', doneOn: '2027-01-05' })).toBe('上一個工種留言：泥作・1/5')
  })

  it('shows the note and photos of earlier trades', () => {
    render(
      <CrewHandoffs
        token="abc"
        handoffs={[
          { trade: '水電', crewName: '阿水', doneOn: '2026-12-20', note: '浴室牆面離地 30 公分有水管', photoIds: [7, 8] },
          { trade: '泥作', crewName: '阿土', doneOn: '2026-12-14', note: '', photoIds: [9] },
        ]}
      />,
    )
    const card = screen.getByRole('region', { name: '上一個工種留言：水電（阿水）・12/20' })
    expect(within(card).getByText('浴室牆面離地 30 公分有水管')).toBeInTheDocument()
    expect(within(card).getAllByRole('img', { name: '交接照片' })).toHaveLength(2)
    expect(screen.getByRole('region', { name: '上一個工種留言：泥作（阿土）・12/14' })).toBeInTheDocument()
  })

  it('renders nothing without handoffs', () => {
    const { container } = render(<CrewHandoffs token="abc" handoffs={[]} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('sends the handoff note with the finish report and shows it afterwards', async () => {
    const after: ShareCrew = { ...base, doneAt: '2026-12-28T08:00:00Z', doneBy: '阿木', handoff: { note: '櫃體後方有插座', photoIds: [] } }
    const view: ShareView = { kind: 'crew', case: { name: '林宅', address: '', clientName: '' }, crew: after }
    const fetchMock = vi.fn((_url: string, _init?: RequestInit) =>
      Promise.resolve(new Response(JSON.stringify(view), { status: 200, headers: { 'Content-Type': 'application/json' } })),
    )
    vi.stubGlobal('fetch', fetchMock)
    render(<Harness />)
    fireEvent.click(screen.getByRole('button', { name: '做完了，回報完工' }))
    fireEvent.change(screen.getByRole('textbox', { name: '給下一個工種的話' }), { target: { value: ' 櫃體後方有插座 ' } })
    fireEvent.click(screen.getByRole('button', { name: '送出完工回報' }))
    expect(await screen.findByRole('heading', { name: '給下一個工種的話' })).toBeInTheDocument()
    const body = JSON.parse(String(fetchMock.mock.calls[0][1]?.body))
    expect(body).toMatchObject({ handoffNote: '櫃體後方有插座', handoffPhotoIds: [] })
    expect(screen.getByText('櫃體後方有插座')).toBeInTheDocument()
  })

  it('keeps earlier trades\' notes unfolded as a warning after the entry confirmation', () => {
    const crew: ShareCrew = { ...base, confirmedAt: null, confirmedBy: '', previousHandoffs: [{ trade: '水電', crewName: '阿水', doneOn: '2026-12-20', note: '牆內有水管', photoIds: [] }] }
    render(<CrewView token="abc" crew={crew} address="" onUpdated={() => {}} />)
    const card = screen.getByRole('region', { name: /^上一個工種留言：水電/ })
    expect(card).toHaveClass('notice--warning')
    expect(card.closest('details')).toBeNull()
    const confirm = screen.getByRole('button', { name: '可以進場，確認' })
    expect(confirm.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('keeps pending handoff photos out of the completion photos when the form opens again', () => {
    const crew: ShareCrew = { ...base, photoIds: [5], handoff: { note: '', photoIds: [6] } }
    render(<CrewView token="abc" crew={crew} address="" onUpdated={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: '做完了，回報完工' }))
    const report = screen.getByRole('form', { name: '完工回報' })
    expect(within(report).getAllByRole('img', { name: '完工照片' })).toHaveLength(1)
    expect(within(report).getAllByRole('img', { name: '交接照片' })).toHaveLength(1)
  })

  it('keeps the open finish form and its photos when the crew confirms entry meanwhile', async () => {
    const pending: ShareCrew = { ...base, confirmedAt: null, confirmedBy: '', photoIds: [], handoff: undefined }
    const confirmed: ShareCrew = { ...pending, confirmedAt: '2026-12-19T02:00:00Z', confirmedBy: '阿木', photoIds: [5], handoff: { note: '', photoIds: [6] } }
    const view: ShareView = { kind: 'crew', case: { name: '林宅', address: '', clientName: '' }, crew: confirmed }
    const sent: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        sent.push(url)
        if (url.endsWith('/crew-photos')) {
          return Promise.resolve(new Response(JSON.stringify({ id: 5 }), { status: 201, headers: { 'Content-Type': 'application/json' } }))
        }
        if (url.endsWith('/crew-photos?for=handoff')) {
          return Promise.resolve(new Response(JSON.stringify({ id: 6 }), { status: 201, headers: { 'Content-Type': 'application/json' } }))
        }
        return Promise.resolve(new Response(JSON.stringify(view), { status: 200, headers: { 'Content-Type': 'application/json' } }))
      }),
    )
    function PendingHarness() {
      const [crew, setCrew] = useState(pending)
      return <CrewView token="abc" crew={crew} address="" onUpdated={(next) => next.crew && setCrew(next.crew)} />
    }
    render(<PendingHarness />)
    fireEvent.click(screen.getByRole('button', { name: '已經做完了？回報完工' }))
    const report = screen.getByRole('form', { name: '完工回報' })
    const photo = new File(['x'], 'p.png', { type: 'image/png' })
    const [doneInput, handoffInput] = Array.from(report.querySelectorAll<HTMLInputElement>('input[type="file"]'))
    fireEvent.change(doneInput, { target: { files: [photo] } })
    expect(await within(report).findByRole('img', { name: '完工照片' })).toBeInTheDocument()
    fireEvent.change(handoffInput, { target: { files: [photo] } })
    expect(await within(report).findByRole('img', { name: '交接照片' })).toBeInTheDocument()
    expect(sent).toEqual(['/api/share/abc/crew-photos', '/api/share/abc/crew-photos?for=handoff'])

    fireEvent.click(screen.getByRole('button', { name: '可以進場，確認' }))
    expect(await screen.findByText(/確認可以進場/)).toBeInTheDocument()
    const still = screen.getByRole('form', { name: '完工回報' })
    expect(within(still).getAllByRole('img', { name: '完工照片' })).toHaveLength(1)
    expect(within(still).getAllByRole('img', { name: '交接照片' })).toHaveLength(1)
  })
})
