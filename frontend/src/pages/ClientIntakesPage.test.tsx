import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ClientIntake, Lead, LeadBoard } from '../api/types.ts'
import { emptyLifestyle } from '../lib/intakeLifestyle.ts'
import { stubScreenWidth } from '../test/wideScreen.ts'
import ClientIntakesPage from './ClientIntakesPage.tsx'

const submitted: ClientIntake = {
  id: 4,
  token: 'tok4',
  label: '王小姐',
  note: '朋友介紹',
  status: 'submitted',
  contactName: '王美麗',
  phone: '0912345678',
  address: '台北市大安區',
  areaPing: 32.5,
  budget: 1500000,
  houseType: 'resale',
  spaces: '三房兩廳',
  finishBy: '2027-06',
  lifestyle: { ...emptyLifestyle, adults: 2, pets: ['cat'], stylesLiked: ['nordic'] },
  photoIds: [11],
  referencePhotoIds: [12],
  createdAt: '2026-12-01T00:00:00Z',
  submittedAt: '2026-12-02T00:00:00Z',
  updatedAt: '2026-12-02T00:00:00Z',
  disabledAt: null,
  caseId: null,
  convertedAt: null,
  lastOpenedAt: null,
  openCount: 0,
  lastRemindedAt: null, remindCount: 0,
}

const submittedLead: Lead = {
  kind: 'intake', id: 4, name: '王美麗', clientName: '王小姐', token: 'tok4', step: 'intake_submitted', waitingFor: 'designer', idleDays: 1, stale: false, budget: 1500000,
  action: { kind: 'create_case', targetId: 4 },
}

const quoteLead: Lead = {
  kind: 'case', id: 9, name: '林宅', clientName: '林太太', step: 'quote_sent', waitingFor: 'client', idleDays: 12, stale: true, action: { kind: 'remind_client', targetId: 21 },
  reminder: { kind: 'quote', title: '報價單 第 1 版', overdue: false, dueOn: '2026-12-31', token: 'tok21', targetId: 21, waitingDays: 12 },
}

const emptyBoard: LeadBoard = { leads: [], paused: [], year: { came: 0, design: 0, construction: 0 } }

const blankMeeting = { case: { name: '林宅', siteRules: '', budget: 0, areaPing: 0, startOn: '', finishOn: '' }, answers: [], ownQuestions: [], needs: [], rooms: [], intake: null, photos: [] }

type Call = { method: string; url: string; body: unknown }

function jsonResponse(body: unknown, status = 200) {
  return Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }))
}

function stubApi(boards: LeadBoard[], intakes: ClientIntake[], posted: unknown = {}): Call[] {
  const calls: Call[] = []
  const queue = [...boards]
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const method = init?.method ?? 'GET'
      const url = String(input)
      calls.push({ method, url, body: init?.body ? JSON.parse(String(init.body)) : undefined })
      if (method === 'POST') {
        return url.endsWith('/pause') || url.endsWith('/resume') ? Promise.resolve(new Response(null, { status: 204 })) : jsonResponse(posted, 201)
      }
      if (method === 'PUT') {
        return jsonResponse({ ...intakes[0], ...(init?.body ? JSON.parse(String(init.body)) : {}) })
      }
      return url.endsWith('/first-meeting') ? jsonResponse(blankMeeting) : url.endsWith('/leads') ? jsonResponse(queue.length > 1 ? queue.shift() : queue[0]) : jsonResponse(intakes)
    }),
  )
  return calls
}

function renderPage(path = '/intakes') {
  render(
    <MemoryRouter initialEntries={[path]}>
      <ClientIntakesPage />
    </MemoryRouter>,
  )
}

describe('ClientIntakesPage', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('lists those waiting for the designer first, each with the wish, the stage, the wait and one main button', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-08T02:00:00Z') })
    stubApi([{ ...emptyBoard, leads: [quoteLead, submittedLead], year: { came: 18, design: 7, construction: 5 } }], [submitted])
    renderPage()
    const yours = within(await screen.findByRole('region', { name: '換你處理' })).getByRole('listitem')
    const theirs = within(screen.getByRole('region', { name: '等對方' })).getByRole('listitem')
    expect(yours.compareDocumentPosition(theirs) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(yours).toHaveTextContent('32.5 坪・大安區・中古屋・預算 150 萬・北歐')
    expect(yours).toHaveTextContent('等你 6 天')
    expect(yours).toHaveTextContent('換你約見面')
    expect(within(yours).getAllByRole('link').map((link) => link.getAttribute('aria-label') ?? link.textContent)).toEqual(['王美麗', 'LINE 約見面：王美麗'])
    expect(decodeURIComponent(within(yours).getByRole('link', { name: /約見面/ }).getAttribute('href') ?? '')).toContain('王美麗您好，謝謝您填了需求調查')
    fireEvent.click(within(yours).getByRole('button', { name: '更多：王美麗' }))
    expect(within(yours).getAllByRole('menuitem').map(({ textContent }) => textContent)).toEqual(['約好了，記時間', '建立案件', '建案抓概算', '複製調查連結', '暫不進行'])

    expect(theirs).toHaveTextContent('報價等確認')
    expect(theirs).toHaveTextContent('12 天沒動')
    expect(decodeURIComponent(within(theirs).getByRole('link', { name: 'LINE 提醒業主：林宅' }).getAttribute('href') ?? '')).toContain('林太太您好，之前傳給您的報價有效到 12/31')
    expect(screen.getByRole('link', { name: '設計中的案件，誰會拖到開工 ›' })).toHaveAttribute('href', '/design-board')
    expect(screen.getByText('近 12 個月來了 18 位新客，其中 7 位簽了設計委託單，5 位簽了工程報價。')).toBeInTheDocument()
  })

  it('gives only the most urgent prospect the solid LINE button and shows where each one is', async () => {
    const second: Lead = { ...submittedLead, id: 6, name: '陳先生', idleDays: 0 }
    const waiting: Lead = { ...submittedLead, id: 7, name: '李小姐', step: 'intake_waiting', waitingFor: 'client', action: { kind: 'remind_intake' } }
    stubApi([{ ...emptyBoard, leads: [submittedLead, second, waiting, quoteLead] }], [submitted])
    renderPage()
    const lines = [await screen.findByRole('link', { name: 'LINE 約見面：王美麗' }), screen.getByRole('link', { name: 'LINE 約見面：陳先生' }), screen.getByRole('link', { name: 'LINE 提醒填寫：李小姐' }), screen.getByRole('link', { name: 'LINE 提醒業主：林宅' })]
    expect(lines.map((line) => line.classList.contains('button--line'))).toEqual([true, false, false, false])
    expect(lines.map((line) => line.classList.contains('button--line-next'))).toEqual([false, true, true, true])
    expect(screen.getAllByRole('img', { name: /^談到：/ }).map((tape) => tape.getAttribute('aria-label'))).toEqual(['談到：約見面', '談到：約見面', '談到：填調查', '談到：已建案'])
  })

  it('keeps the solid LINE button in the opened profile on a desk', async () => {
    stubScreenWidth(1280)
    stubApi([{ ...emptyBoard, leads: [submittedLead, quoteLead] }], [submitted])
    renderPage()
    expect(await screen.findByRole('link', { name: 'LINE 約見面：王美麗' })).toHaveClass('button--line')
    expect(screen.getByRole('link', { name: 'LINE 提醒業主：林宅' })).toHaveClass('button--line-next')
  })

  it('opens a prospect as a profile with the next step at the bottom, also from older links', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-08T02:00:00Z') })
    stubApi([{ ...emptyBoard, leads: [quoteLead, submittedLead] }], [submitted])
    renderPage('/intakes?open=4')
    expect(await screen.findByRole('heading', { level: 1, name: '王美麗' })).toBeInTheDocument()
    expect(screen.queryByText('林宅')).toBeNull()
    expect(screen.getByRole('link', { name: '返回' })).toHaveAttribute('href', '/intakes')
    expect(screen.getByRole('link', { name: '撥打 0912345678' })).toHaveAttribute('href', 'tel:0912345678')
    expect(within(screen.getByRole('region', { name: '風格' })).getByText('北歐')).toBeInTheDocument()
    expect(screen.getByText('大人 2 位')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: '現況照片 1' })).toHaveAttribute('src', '/api/client-intake-photos/11?size=screen')
    expect(screen.getByRole('img', { name: '參考照片 1' })).toHaveAttribute('src', '/api/client-intake-photos/12?size=screen')
    expect(within(screen.getByRole('region', { name: '要傳的 LINE' })).getByText(/王美麗您好，謝謝您填了需求調查/)).toBeInTheDocument()
    expect(within(screen.getByRole('contentinfo')).getByRole('link', { name: 'LINE 約見面：王美麗' })).toBeInTheDocument()
  })

  it('records the meeting and the note in the profile', async () => {
    const calls = stubApi([{ ...emptyBoard, leads: [submittedLead] }], [submitted])
    renderPage('/intakes?open=4')
    fireEvent.click(await screen.findByRole('button', { name: '約好了，記時間' }))
    fireEvent.change(screen.getByLabelText(/^見面日期/), { target: { value: '2026-12-28' } })
    fireEvent.click(screen.getByRole('button', { name: '記下見面時間' }))
    await waitFor(() => expect(calls.find(({ method, url }) => method === 'PUT' && url.endsWith('/meeting'))?.body).toEqual({ meetingOn: '2026-12-28', meetingAt: '' }))
    expect(screen.queryByRole('button', { name: '儲存筆記' })).toBeNull()
    fireEvent.change(screen.getByRole('textbox', { name: /^筆記/ }), { target: { value: '怕吵' } })
    fireEvent.click(screen.getByRole('button', { name: '儲存筆記' }))
    await waitFor(() => expect(calls.find(({ method, url }) => method === 'PUT' && url === '/api/client-intakes/4')?.body).toEqual({ label: '王小姐', note: '怕吵' }))
  })

  it('moves an arranged prospect to those waited for, and asks for the case after the meeting', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-08T02:00:00Z') })
    const arranged: Lead = { ...submittedLead, waitingFor: 'client', nextAppointment: { startsOn: '2026-12-10', startsAt: '14:00', title: '見面' } }
    stubApi([{ ...emptyBoard, leads: [arranged] }], [{ ...submitted, meetingOn: '2026-12-10', meetingAt: '14:00' }])
    renderPage()
    const row = within(await screen.findByRole('region', { name: '等對方' })).getByRole('listitem')
    expect(row).toHaveTextContent('約好 12/10 14:00')
    expect(row).toHaveTextContent('還有 2 天')
    expect(within(row).getByRole('link', { name: '準備見面要問的：王美麗' })).toHaveAttribute('href', '/cases/new?intake=4&then=first-meeting')
    cleanup()

    stubApi([{ ...emptyBoard, leads: [{ ...submittedLead, metOn: '2026-12-07' }] }], [submitted])
    renderPage()
    const met = within(await screen.findByRole('region', { name: '換你處理' })).getByRole('listitem')
    expect(met).toHaveTextContent('見過了')
    expect(within(met).getByRole('link', { name: '建立案件：王美麗' })).toHaveAttribute('href', '/cases/new?intake=4')
  })

  it('shows the list and the first prospect side by side on a desk', async () => {
    stubScreenWidth(1280)
    stubApi([{ ...emptyBoard, leads: [submittedLead, quoteLead] }], [submitted])
    renderPage()
    const profile = await screen.findByRole('region', { name: '王美麗' })
    expect(within(profile).getByRole('link', { name: 'LINE 約見面：王美麗' })).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: 'LINE 約見面：王美麗' })).toHaveLength(1)
    expect(screen.getByRole('link', { name: '王美麗' })).toHaveAttribute('aria-current', 'true')
    fireEvent.click(screen.getByRole('link', { name: '林宅' }))
    expect(await screen.findByRole('region', { name: '林宅' })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: '王美麗' })).toBeNull()
  })

  it('says whether the prospect opened the portfolio and mentions it when asking again', async () => {
    const link = { id: 3, token: 'ptok', intakeId: 5, workIds: [], updatedAt: '2026-12-10T02:00:00Z', lastOpenedAt: '2026-12-11T02:00:00Z', openCount: 2 }
    const waiting: ClientIntake = { ...submitted, id: 5, status: 'waiting', submittedAt: null, updatedAt: null, portfolio: link }
    const lead: Lead = { ...submittedLead, id: 5, name: '陳先生', clientName: '陳先生', token: 'tok5', step: 'intake_waiting', waitingFor: 'client', action: { kind: 'remind_intake' } }
    stubApi([{ ...emptyBoard, leads: [lead] }], [waiting])
    renderPage()
    const row = (await screen.findByText('作品集看過 2 次，12/11 10:00')).closest('li')
    const message = decodeURIComponent(within(row as HTMLElement).getByRole('link', { name: /^LINE 提醒填寫/ }).getAttribute('href') ?? '')
    expect(message).toMatch(/作品集也可以再看看：\nhttp.*\/s\/ptok$/)
  })

  it('records the reminder and shows when it was sent', async () => {
    const reminded = { ...quoteLead, stale: false, lastRemindedAt: '2026-12-15T02:00:00Z', remindCount: 1 }
    const calls = stubApi([{ ...emptyBoard, leads: [quoteLead] }, { ...emptyBoard, leads: [reminded] }], [])
    renderPage()
    fireEvent.click(await screen.findByRole('link', { name: /^LINE 提醒業主/ }))
    expect(await screen.findByText('上次提醒 12/15・共 1 次')).toBeInTheDocument()
    expect(calls.find((call) => call.method === 'POST')?.url).toBe('/api/quotes/21/reminded')
  })

  it('creates a link from an empty list and offers it for LINE right away', async () => {
    const created: ClientIntake = { ...submitted, id: 5, token: 'tok5', label: '陳先生', note: '', status: 'waiting', contactName: '', submittedAt: null, updatedAt: null }
    const lead: Lead = { ...submittedLead, id: 5, name: '陳先生', clientName: '陳先生', token: 'tok5', step: 'intake_waiting', waitingFor: 'client', idleDays: 0, action: { kind: 'send_intake' } }
    const calls = stubApi([emptyBoard, { ...emptyBoard, leads: [lead] }], [created], created)
    renderPage()
    fireEvent.change(await screen.findByLabelText(/^稱呼/), { target: { value: '陳先生' } })
    fireEvent.click(screen.getByRole('button', { name: '產生需求調查連結' }))
    const card = await screen.findByRole('region', { name: '需求調查連結已產生' })
    expect(decodeURIComponent(within(card).getByRole('link', { name: '傳到 LINE' }).getAttribute('href') ?? '')).toContain('陳先生您好')
    expect(calls.find((call) => call.method === 'POST')?.body).toEqual({ label: '陳先生', note: '' })
    expect(await screen.findByText('調查還沒填')).toBeInTheDocument()
    fireEvent.click(within(card).getByRole('button', { name: '完成' }))
    expect(screen.getByRole('button', { name: '傳需求調查給新客' })).toBeInTheDocument()
  })

  it('takes a lead off the list with a reason and brings it back', async () => {
    const paused = { kind: 'case' as const, id: 9, name: '林宅', reason: '預算不夠', pausedAt: '2026-12-15T02:00:00Z' }
    const calls = stubApi([{ ...emptyBoard, leads: [quoteLead] }, { ...emptyBoard, paused: [paused] }, { ...emptyBoard, leads: [quoteLead] }], [])
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: '更多：林宅' }))
    fireEvent.click(screen.getByRole('menuitem', { name: '暫不進行' }))
    fireEvent.change(screen.getByLabelText(/^原因/), { target: { value: ' 預算不夠 ' } })
    fireEvent.click(screen.getByRole('button', { name: '確定暫不進行' }))
    expect(await screen.findByText('暫不進行 1 位')).toBeInTheDocument()
    expect(screen.getByText(/封存・預算不夠$/)).toBeInTheDocument()
    expect(calls.find((call) => call.url.endsWith('/pause'))).toMatchObject({ url: '/api/cases/9/pause', body: { reason: '預算不夠' } })
    fireEvent.click(screen.getByRole('button', { name: '恢復洽談：林宅' }))
    await waitFor(() => expect(screen.queryByText('暫不進行 1 位')).toBeNull())
    expect(calls.some((call) => call.method === 'POST' && call.url === '/api/cases/9/unarchive')).toBe(true)
  })

  it('keeps converted intakes folded and still opens them from their link', async () => {
    const converted: ClientIntake = { ...submitted, status: 'converted', caseId: 12, convertedAt: '2026-12-03T00:00:00Z' }
    stubApi([{ ...emptyBoard, leads: [quoteLead] }], [converted])
    renderPage('/intakes?open=4')
    expect(await screen.findByRole('link', { name: '看案件：王美麗' })).toHaveAttribute('href', '/cases/12')
    cleanup()
    renderPage()
    const closed = (await screen.findByText('已建案與停用的需求調查 1 份')).closest('details')
    expect(closed).not.toHaveAttribute('open')
    expect(closed).toHaveTextContent('已建案')
  })
})
