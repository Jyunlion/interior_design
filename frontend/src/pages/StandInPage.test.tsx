import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { StandIn, StandInCandidate, VisitAsk } from '../api/types.ts'
import StandInPage from './StandInPage.tsx'

const dates = { startsOn: '2026-12-28', endsOn: '2026-12-29' }

function ask(id: number, crewName: string, fields: Partial<VisitAsk> = {}): VisitAsk {
  return { id, contactId: id, crewName, ...dates, shareToken: `ask-${id}`, sentAt: null, openedAt: null, toldAt: null, answer: '', answerStartsOn: '', answerEndsOn: '', note: '', answeredAt: null, ...fields }
}

function candidate(contactId: number, name: string, fields: Partial<StandInCandidate> = {}): StandInCandidate {
  return { contactId, name, phone: '0912', trades: ['水電'], sameTrade: true, busy: [], lastCase: '', ...fields }
}

const visit = { id: 9, caseId: 3, caseName: '王宅', caseAddress: '台北市信義區松仁路 100 號', trade: '水電', crewName: '阿德', crewPhone: '', ...dates, doneAt: null, agreedPay: 5000, note: '' } as unknown as StandIn['visit']

let standIn: StandIn
let calls: { method: string; path: string; body: unknown }[]

function answer(method: string, path: string): Response {
  if (path.endsWith('/link')) {
    return Response.json({ token: 'entry', work: { hasConfirmedQuote: false, items: [] } })
  }
  if (path.startsWith('/api/share-links/')) {
    return new Response(null, { status: 204 })
  }
  if (path.endsWith('/asks')) {
    standIn = { ...standIn, candidates: standIn.candidates.map((each) => ({ ...each, ask: each.ask ?? ask(each.contactId, each.name) })) }
  }
  if (path.endsWith('/choose')) {
    standIn = { ...standIn, visit: { ...standIn.visit, crewName: '阿明' }, candidates: [], found: { ask: ask(1, '阿明'), before: { ...dates, name: '阿德', told: true, toldAt: null }, others: [ask(2, '阿土', { sentAt: '2026-12-25T01:00:00Z' })], notified: false, canUndo: true } }
  }
  if (path.endsWith('/undo')) {
    standIn = { ...standIn, visit, found: undefined, candidates: [candidate(1, '阿明', { ask: ask(1, '阿明') })] }
  }
  return method === 'GET' || path.includes('/stand-in') ? Response.json(standIn) : new Response(null, { status: 204 })
}

function show() {
  render(
    <MemoryRouter initialEntries={['/schedule/9/stand-in']}>
      <Routes>
        <Route path="/schedule/:visitId/stand-in" element={<StandInPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

const lineText = (link: HTMLElement) => decodeURIComponent(link.getAttribute('href') ?? '')

describe('StandInPage', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-25T02:00:00Z'))
    vi.stubGlobal('scrollTo', vi.fn())
    calls = []
    standIn = { visit, district: '台北市信義區', blocked: false, candidates: [candidate(1, '阿明'), candidate(2, '阿土'), candidate(3, '阿木', { sameTrade: false, trades: ['木作'] })] }
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const [method, path] = [init?.method ?? 'GET', String(input)]
      calls.push({ method, path, body: init?.body ? JSON.parse(String(init.body)) : null })
      return Promise.resolve(answer(method, path))
    }))
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('has a ready question for everyone of the trade, with one green button', async () => {
    show()
    const list = await screen.findByRole('region', { name: '會做水電的師傅' })
    const first = within(list).getByRole('link', { name: '傳 LINE 問阿明' })
    expect(first).toHaveClass('button--line')
    expect(within(list).getByRole('link', { name: '傳 LINE 問阿土' })).toHaveClass('button--secondary')
    expect(within(list).getAllByText('這幾天沒排')).toHaveLength(2)
    expect(calls.find(({ path }) => path.endsWith('/asks'))?.body).toEqual({ crewContactIds: [1, 2] })
    for (const secret of ['王宅', '松仁路']) {
      expect(lineText(first)).not.toContain(secret)
    }
    expect(screen.getByText('其他工種 1 位')).toBeInTheDocument()

    fireEvent.click(first)
    await waitFor(() => expect(calls.some(({ path }) => path === '/api/share-links/ask-1/sent')).toBe(true))
  })

  it('chooses who can come, then offers every message and a way back', async () => {
    standIn.candidates = [candidate(1, '阿明', { ask: ask(1, '阿明', { answer: 'yes', answeredAt: '2026-12-25T01:30:00Z', note: '早上到' }) }), candidate(2, '阿土', { ask: ask(2, '阿土', { sentAt: '2026-12-25T01:00:00Z' }) })]
    show()
    const can = await screen.findByRole('region', { name: '可以來' })
    expect(within(can).getByText('「早上到」')).toBeInTheDocument()
    await waitFor(() => expect(calls.find(({ path }) => path.endsWith('/seen'))?.body).toEqual({ until: '2026-12-25T01:30:00Z' }))
    fireEvent.click(within(can).getByRole('button', { name: '就請阿明' }))

    expect(await screen.findByText('把進場通知傳給阿明')).toBeInTheDocument()
    const others = screen.getByRole('region', { name: '也要說一聲' })
    expect(lineText(within(others).getByRole('link', { name: '傳 LINE 告訴阿德' }))).toContain('這次不用過來了')
    const thanks = within(others).getByRole('link', { name: '傳 LINE 告訴阿土' })
    expect(lineText(thanks)).toContain('這次已經找到人了，謝謝您')
    expect(lineText(thanks)).not.toContain('王宅')

    fireEvent.click(screen.getByRole('button', { name: '復原' }))
    expect(await screen.findByRole('link', { name: '傳 LINE 問阿明' })).toBeInTheDocument()
  })

  it('explains what to do when the crew already reported work', async () => {
    standIn.blocked = true
    show()
    expect(await screen.findByText(/不能直接換人/)).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: '傳 LINE 問阿明' })).toBeNull()
    expect(calls.some(({ path }) => path.endsWith('/asks'))).toBe(false)
  })
})
