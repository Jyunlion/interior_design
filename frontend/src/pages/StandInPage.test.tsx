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
let nearby: unknown[]
let calls: { method: string; path: string; body: unknown }[]

function answer(method: string, path: string): Response {
  if (path.endsWith('/link')) {
    return Response.json({ token: 'entry', work: { hasConfirmedQuote: false, items: [] } })
  }
  if (path.startsWith('/api/schedule?')) {
    return Response.json(nearby)
  }
  if (path.startsWith('/api/share-links/')) {
    return new Response(null, { status: 204 })
  }
  if (path.includes('/asks')) {
    standIn = { ...standIn, candidates: standIn.candidates.map((each) => ({ ...each, ask: each.ask ?? ask(each.contactId, each.name) })) }
  }
  if (path.includes('/choose')) {
    standIn = { ...standIn, visit: { ...standIn.visit, crewName: '阿明' }, candidates: [], found: { ask: ask(1, '阿明'), before: { ...dates, name: '阿德', told: true, toldAt: null }, others: [ask(2, '阿土', { sentAt: '2026-12-25T01:00:00Z' })], notified: false, canUndo: true } }
  }
  if (path.endsWith('/undo')) {
    standIn = { ...standIn, visit, found: undefined, candidates: [candidate(1, '阿明', { ask: ask(1, '阿明') })] }
  }
  if (path.endsWith('/phone-confirmation')) {
    return Response.json(standIn.visit)
  }
  return method === 'GET' || path.includes('/stand-in') ? Response.json(standIn) : new Response(null, { status: 204 })
}

function show() {
  return render(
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
    nearby = []
    sessionStorage.clear()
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

  it('takes whoever agreed by phone without a LINE question, and keeps the place after the call', async () => {
    const { unmount } = show()
    fireEvent.click(await screen.findByRole('link', { name: '打電話給阿土' }))
    const said = await screen.findByRole('group', { name: '阿土電話裡怎麼說' })
    expect(screen.getByRole('button', { name: '就請阿土' })).toHaveClass('button--primary')
    expect(screen.queryByRole('group', { name: '阿明電話裡怎麼說' })).toBeNull()
    fireEvent.click(within(said).getByRole('button', { name: '不行' }))
    await waitFor(() => expect(calls.find(({ path }) => path.endsWith('/phone'))?.body).toEqual({ contactId: 2, answer: 'no' }))
    unmount()

    const scrolled = vi.fn()
    HTMLElement.prototype.scrollIntoView = scrolled
    show()
    expect(await screen.findByRole('group', { name: '阿土電話裡怎麼說' })).toBeInTheDocument()
    await waitFor(() => expect(scrolled).toHaveBeenCalled())
    fireEvent.click(screen.getByRole('button', { name: '就請阿明' }))
    await waitFor(() => expect(calls.find(({ path }) => path.endsWith('/choose'))?.body).toEqual({ askId: 0, contactId: 1 }))
  })

  it('takes back what was written down after a call', async () => {
    standIn.candidates = [candidate(1, '阿明', { ask: ask(1, '阿明', { answer: 'yes', byPhone: true, answeredAt: '2026-12-25T01:30:00Z' }) })]
    show()
    expect(await screen.findByText(/電話說的/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '✓ 可以', pressed: true }))
    await waitFor(() => expect(calls.find(({ path }) => path.endsWith('/phone'))?.body).toEqual({ contactId: 1, answer: '' }))
  })

  it('warns before taking a crew who works elsewhere on those days, and keeps showing the clash', async () => {
    standIn.candidates = [candidate(1, '阿明', { busy: [{ id: 5, caseId: 8, caseName: '林宅', trade: '水電', startsOn: '2026-12-29', endsOn: '2026-12-30', confirmed: false }] })]
    nearby = [{ ...visit, crewName: '阿明' }, { ...visit, id: 5, caseId: 8, caseName: '林宅', crewName: '阿明', startsOn: '2026-12-29', endsOn: '2026-12-30' }]
    show()
    fireEvent.click(await screen.findByRole('button', { name: '就請阿明' }))
    expect(screen.getByRole('alert')).toHaveTextContent('撞期：阿明 12/29（二）～12/30（三）也排在林宅。還是要請他嗎？')
    expect(calls.some(({ path }) => path.endsWith('/choose'))).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: '先不要' }))
    fireEvent.click(screen.getByRole('button', { name: '就請阿明' }))
    fireEvent.click(screen.getByRole('button', { name: '照樣請阿明' }))
    expect(await screen.findByText('把進場通知傳給阿明')).toBeInTheDocument()
    expect(await screen.findByText('撞期：12/29（二）也排在林宅')).toBeInTheDocument()
  })

  it('shows who said yes after somebody was chosen, with thanks or a switch', async () => {
    const late = ask(7, '阿土', { contactId: 2, answer: 'yes', sentAt: '2026-12-25T01:00:00Z', answeredAt: '2026-12-25T01:40:00Z' })
    standIn = { ...standIn, visit: { ...visit, crewName: '阿明' }, candidates: [candidate(2, '阿土', { ask: late })], found: { ask: ask(1, '阿明'), before: { ...dates, name: '阿德', told: false, toldAt: null }, others: [late], notified: true, canUndo: false } }
    show()
    const others = await screen.findByRole('region', { name: '阿土也說可以' })
    expect(lineText(within(others).getByRole('link', { name: '傳 LINE 謝謝阿土' }))).toContain('這次已經找到人了，謝謝您')
    fireEvent.click(within(others).getByRole('button', { name: '改請阿土' }))
    await waitFor(() => expect(calls.find(({ path }) => path.endsWith('/choose'))?.body).toEqual({ askId: 7, contactId: 0 }))
  })

  it('hands the remaining days to somebody else when the crew already reported work', async () => {
    standIn = { ...standIn, visit: { ...visit, startsOn: '2026-12-23' }, blocked: true, reported: ['labor', 'claim'], rest: { startsOn: '2026-12-26', endsOn: '2026-12-29', keeps: { startsOn: '2026-12-23', endsOn: '2026-12-25' } }, days: ['2026-12-26', '2026-12-28', '2026-12-29'] }
    show()
    const rest = await screen.findByRole('region', { name: '交給別人的日子' })
    expect(rest).toHaveTextContent('阿德做到 12/25（五），後面交給別人。阿德回報過的出工、請款都留在他那筆。')
    expect(lineText(await screen.findByRole('link', { name: '傳 LINE 問阿明' }))).toContain('日期：12/26（六）～12/29（二）')
    fireEvent.change(within(rest).getByRole('combobox', { name: '從哪天換人' }), { target: { value: '2026-12-28' } })
    await waitFor(() => expect(calls.some(({ path }) => path === '/api/schedule/9/stand-in?from=2026-12-28&to=2026-12-29')).toBe(true))
    await waitFor(() => expect(screen.getByRole('button', { name: '就請阿明' })).toBeEnabled())
    fireEvent.click(screen.getByRole('button', { name: '就請阿明' }))
    await waitFor(() => expect(calls.some(({ path }) => path === '/api/schedule/9/stand-in/choose?from=2026-12-28&to=2026-12-29')).toBe(true))
  })

  it('finds somebody for one sick day and leaves the other days with the first crew', async () => {
    standIn = { ...standIn, days: ['2026-12-28', '2026-12-29'] }
    show()
    const days = await screen.findByRole('region', { name: '交給別人的日子' })
    expect(days).toHaveTextContent('整段都換人，阿德這次不用來。')
    standIn = { ...standIn, rest: { startsOn: '2026-12-28', endsOn: '2026-12-28', covers: true } }
    fireEvent.change(within(days).getByRole('combobox', { name: '到哪天' }), { target: { value: '2026-12-28' } })
    await waitFor(() => expect(calls.some(({ path }) => path === '/api/schedule/9/stand-in?from=2026-12-28&to=2026-12-28')).toBe(true))
    expect(await screen.findByText('只換 12/28（一），其他天還是阿德來做。')).toBeInTheDocument()
    expect(lineText(screen.getByRole('link', { name: '傳 LINE 問阿明' }))).toContain('日期：12/28（一）')
  })

  it('confirms the chosen crew by phone and takes it back', async () => {
    const chosen = { ...visit, crewName: '阿明', confirmedAt: null, reschedule: null } as StandIn['visit']
    standIn = { ...standIn, visit: chosen, found: { ask: ask(1, '阿明'), before: { ...dates, name: '阿德', told: true, toldAt: null, visitId: 8, covers: true }, others: [], notified: false, canUndo: true } }
    show()
    expect(await screen.findByText(/其他天還是阿德來做/)).toBeInTheDocument()
    expect(lineText(screen.getByRole('link', { name: '傳 LINE 告訴阿德' }))).toContain('您那幾天不用來，其他天照常')
    standIn = { ...standIn, visit: { ...chosen, confirmedAt: '2026-12-25T02:00:00Z', confirmedByPhone: true } }
    fireEvent.click(screen.getByRole('button', { name: '阿明電話確認了' }))
    expect(await screen.findByText('✓ 電話確認，阿明會來')).toBeInTheDocument()
    expect(calls).toContainEqual({ method: 'PUT', path: '/api/schedule/9/phone-confirmation', body: { confirmed: true } })
    expect(await screen.findByText('需要的話，把地址和做法傳給阿明')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '復原阿明的電話確認' }))
    await waitFor(() => expect(calls).toContainEqual({ method: 'PUT', path: '/api/schedule/9/phone-confirmation', body: { confirmed: false } }))
  })

  it('says where the remaining days went once they were handed over', async () => {
    standIn = { ...standIn, blocked: true, reported: ['claim'], handedTo: { visitId: 12, crewName: '阿明' } }
    show()
    expect(await screen.findByText('剩下的日子已經交給阿明了。')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '去排程' })).toHaveAttribute('href', '/cases/3?tab=schedule#schedule-12')
    expect(screen.queryByRole('link', { name: '傳 LINE 問阿明' })).toBeNull()
    expect(calls.some(({ path }) => path.endsWith('/asks'))).toBe(false)
  })
})
