import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ClientIntake, Lead, LeadBoard } from '../api/types.ts'
import { emptyLifestyle } from '../lib/intakeLifestyle.ts'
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
      return url.endsWith('/leads') ? jsonResponse(queue.length > 1 ? queue.shift() : queue[0]) : jsonResponse(intakes)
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
  afterEach(() => vi.unstubAllGlobals())

  it('shows intakes and unsigned cases in one list with the step, the wait and the next action', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-08T02:00:00Z') })
    stubApi([{ ...emptyBoard, leads: [quoteLead, submittedLead], year: { came: 18, design: 7, construction: 5 } }], [submitted])
    renderPage('/intakes?open=4')

    const list = await screen.findByRole('list', { name: '洽談中的客人' })
    const [quote, intake] = [within(list).getByText('林宅').closest('li'), within(list).getByText('王美麗').closest('li')]
    expect(quote).toHaveTextContent('等對方')
    expect(quote).toHaveTextContent('報價等確認・12 天沒動')
    expect(within(quote as HTMLElement).getByRole('link', { name: '林宅' })).toHaveAttribute('href', '/cases/9')
    const remind = within(quote as HTMLElement).getByRole('link', { name: 'LINE 提醒業主' })
    expect(decodeURIComponent(remind.getAttribute('href') ?? '')).toContain('林太太您好，之前傳給您的報價有效到 12/31')

    expect(intake).toHaveTextContent('換你處理')
    expect(intake).toHaveTextContent('問卷已填・已等你 6 天')
    const meet = within(intake as HTMLElement).getByRole('link', { name: 'LINE 約見面：王美麗' })
    expect(decodeURIComponent(meet.getAttribute('href') ?? '')).toContain('王美麗您好，謝謝您填了需求調查')
    expect(within(quote as HTMLElement).queryByRole('link', { name: /約見面/ })).toBeNull()
    expect(within(intake as HTMLElement).getByRole('link', { name: '建立案件' })).toHaveAttribute('href', '/cases/new?intake=4')
    expect(screen.getByText('同住成員：大人 2 位')).toBeInTheDocument()
    expect(screen.getByText('喜歡的風格：北歐')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: '現況照片' }).closest('a')).toHaveAttribute('href', '/api/client-intake-photos/11')
    expect(screen.getByRole('img', { name: '參考照片' }).closest('a')).toHaveAttribute('href', '/api/client-intake-photos/12')
    expect(screen.getByText('看填寫的需求與連結').closest('details')).toHaveAttribute('open')
    expect(screen.getByText('近 12 個月來了 18 位新客，其中 7 位簽了設計委託單，5 位簽了工程報價。')).toBeInTheDocument()
  })

  it('shows the arranged meeting instead of the wait, and asks for the next step after it', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-08T02:00:00Z') })
    const meeting = { startsOn: '2026-12-10', startsAt: '', title: '見面' }
    stubApi([{ ...emptyBoard, leads: [{ ...submittedLead, waitingFor: 'client', nextAppointment: meeting }] }], [{ ...submitted, meetingOn: '2026-12-10' }])
    renderPage()
    const row = (await screen.findByText('王美麗')).closest('li')
    expect(row).toHaveTextContent('約好了')
    expect(row).toHaveTextContent('問卷已填・12/10（四）見面')
    expect(row).not.toHaveTextContent('已等你')
    expect(screen.queryByRole('link', { name: /約見面/ })).toBeNull()
    expect(screen.getByRole('button', { name: '改見面時間：王美麗' })).toBeInTheDocument()
    cleanup()

    vi.setSystemTime(new Date('2026-12-11T02:00:00Z'))
    renderPage()
    expect((await screen.findByText('王美麗')).closest('li')).toHaveTextContent('問卷已填・12/10（四）見面，見過了嗎？選下一步')
  })

  it('says whether the prospect opened the portfolio and mentions it when asking again', async () => {
    const link = { id: 3, token: 'ptok', intakeId: 5, workIds: [], updatedAt: '2026-12-10T02:00:00Z', lastOpenedAt: '2026-12-11T02:00:00Z', openCount: 2 }
    const waiting: ClientIntake = { ...submitted, id: 5, status: 'waiting', submittedAt: null, updatedAt: null, portfolio: link }
    const lead: Lead = { ...submittedLead, id: 5, name: '陳先生', clientName: '陳先生', token: 'tok5', step: 'intake_waiting', waitingFor: 'client', action: { kind: 'remind_intake' } }
    const built: ClientIntake = { ...submitted, id: 6, status: 'converted', caseId: 9, portfolio: { ...link, id: 4, lastOpenedAt: null, openCount: 0 } }
    stubApi([{ ...emptyBoard, leads: [lead, quoteLead] }], [waiting, built])
    renderPage()
    const row = (await screen.findByText('作品集看過 2 次，12/11 10:00')).closest('li')
    const message = decodeURIComponent(within(row as HTMLElement).getByRole('link', { name: 'LINE 提醒填寫' }).getAttribute('href') ?? '')
    expect(message).toMatch(/作品集也可以再看看：\nhttp.*\/s\/ptok$/)
    expect(screen.getByText('作品集 12/10 傳過，還沒打開').closest('li')).toHaveTextContent('林宅')
  })

  it('records the reminder and shows when it was sent', async () => {
    const reminded = { ...quoteLead, stale: false, lastRemindedAt: '2026-12-15T02:00:00Z', remindCount: 1 }
    const calls = stubApi([{ ...emptyBoard, leads: [quoteLead] }, { ...emptyBoard, leads: [reminded] }], [])
    renderPage()
    fireEvent.click(await screen.findByRole('link', { name: 'LINE 提醒業主' }))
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
    expect(await screen.findByText('問卷未填・', { exact: false })).toBeInTheDocument()
    fireEvent.click(within(card).getByRole('button', { name: '完成' }))
    expect(screen.getByRole('button', { name: '傳需求調查給新客' })).toBeInTheDocument()
  })

  it('takes a lead off the list with a reason and brings it back', async () => {
    const paused = { kind: 'case' as const, id: 9, name: '林宅', reason: '預算不夠', pausedAt: '2026-12-15T02:00:00Z' }
    const calls = stubApi([{ ...emptyBoard, leads: [quoteLead] }, { ...emptyBoard, paused: [paused] }, { ...emptyBoard, leads: [quoteLead] }], [])
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: '暫不進行：林宅' }))
    fireEvent.change(screen.getByLabelText(/^原因/), { target: { value: ' 預算不夠 ' } })
    fireEvent.click(screen.getByRole('button', { name: '確定暫不進行' }))
    expect(await screen.findByText('暫不進行 1 位')).toBeInTheDocument()
    expect(screen.getByText(/封存・預算不夠$/)).toBeInTheDocument()
    expect(calls.find((call) => call.url.endsWith('/pause'))).toMatchObject({ url: '/api/cases/9/pause', body: { reason: '預算不夠' } })
    fireEvent.click(screen.getByRole('button', { name: '恢復洽談：林宅' }))
    await waitFor(() => expect(screen.queryByText('暫不進行 1 位')).toBeNull())
    expect(calls.some((call) => call.method === 'POST' && call.url === '/api/cases/9/unarchive')).toBe(true)
  })

  it('keeps converted and disabled intakes in a closed section that opens for its link', async () => {
    const converted: ClientIntake = { ...submitted, status: 'converted', caseId: 12, convertedAt: '2026-12-03T00:00:00Z' }
    stubApi([{ ...emptyBoard, leads: [quoteLead] }], [converted])
    renderPage('/intakes?open=4')
    const closed = (await screen.findByText('已建案與停用的需求調查 1 份')).closest('details')
    expect(closed).toHaveAttribute('open')
    expect(screen.getByRole('link', { name: '王美麗' })).toHaveAttribute('href', '/cases/12')
    expect(screen.getByText('已建案')).toBeInTheDocument()
  })
})
