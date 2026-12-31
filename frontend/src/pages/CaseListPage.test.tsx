import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Case, CaseClientTodo } from '../api/types.ts'
import CaseListPage from './CaseListPage.tsx'

function jsonResponse(body: unknown) {
  return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })
}

function makeCase(id: number, name: string, clientRemindsDue: number): Case {
  return {
    id, name, clientName: '王大明', clientPhone: '', address: '', areaPing: 0, needsPermit: false, permitStage: '', warrantyStart: '',
    warrantyMonths: 12, startOn: '', finishOn: '', siteRules: '', offWeekdays: [0], workOnHolidays: false, extraOffDates: [], workHours: '', warranty: null, notes: '', createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z', archivedAt: null, acceptedAt: null, acceptedBy: '', acceptanceSigned: false,
    summary: {
      confirmedQuoteTotal: 0, approvedChangeTotal: 0, pendingChangeTotal: 0, contractTotal: 0, changeOrderPercent: 0, changeOrderWarning: false,
      paidTotal: 0, overduePaymentsCount: 0, signedDocumentsCount: 0, openPunchItems: 0, pendingSelections: 0, quoteWaitingDays: null,
      clientRemindsDue,
    },
  }
}

const meeting: CaseClientTodo = {
  kind: 'meeting', title: '2026-12-01 廚房討論', overdue: false, token: 'm1', targetId: 41, since: '2026-12-01T02:00:00Z', waitingDays: 10,
}

function stubApi(cases: Case[], todos: Record<number, CaseClientTodo[]>, extra: Record<string, unknown> = {}) {
  const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    const todoMatch = url.match(/\/api\/cases\/(\d+)\/client-todos/)
    if (todoMatch) {
      return Promise.resolve(jsonResponse(todos[Number(todoMatch[1])] ?? []))
    }
    if (url.includes('/reminded') && init?.method === 'POST') {
      return Promise.resolve(jsonResponse({ lastRemindedAt: '2026-12-15T02:00:00Z', remindCount: 1 }))
    }
    if (url.includes('/api/cases?archived=true') && extra.archived) {
      return Promise.resolve(jsonResponse(extra.archived))
    }
    if (url.match(/\/api\/cases(\?|$)/)) {
      return Promise.resolve(jsonResponse(cases))
    }
    const extraKey = Object.keys(extra).find((key) => url.includes(key))
    if (extraKey) {
      return Promise.resolve(jsonResponse(extra[extraKey]))
    }
    if (url.includes('/api/day-reminders')) {
      return Promise.resolve(jsonResponse({ crews: [], appointments: [] }))
    }
    return Promise.resolve(jsonResponse([]))
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function Where() {
  const location = useLocation()
  return <p data-testid="where">{location.pathname + location.hash}</p>
}

function renderPage(path = '/') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/" element={<CaseListPage />} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('CaseListPage reminders', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('stays on the page and says so when signing out fails, and leaves once it works', async () => {
    const fetchMock = stubApi([makeCase(1, '林宅', 0)], {}, { '/auth/logout': { authenticated: false } })
    const answer = fetchMock.getMockImplementation()
    let online = false
    fetchMock.mockImplementation((input, init) => (String(input).includes('/auth/logout') && !online ? Promise.reject(new TypeError('Failed to fetch')) : answer!(input, init)))
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: '登出' }))
    expect(await screen.findByText('還沒登出。網路不穩，請稍後再試')).toBeInTheDocument()
    expect(screen.queryByTestId('where')).toBeNull()
    online = true
    fireEvent.click(screen.getByRole('button', { name: '登出' }))
    expect(await screen.findByTestId('where')).toHaveTextContent('/login')
  })

  it('names one case per row and opens the others in place, without filtering the case list', async () => {
    stubApi([makeCase(1, '林宅', 1), makeCase(2, '陳宅', 0), makeCase(3, '張宅', 2)], {})
    renderPage()
    const today = await screen.findByRole('region', { name: '今天要做的事' })
    expect(within(today).getByRole('link', { name: /^該提醒業主 3 件\s?先看林宅/ })).toHaveAttribute('href', '/cases/1#waiting-client')
    const others = within(today).getByRole('button', { name: '共 2 案：該提醒業主 3 件' })
    fireEvent.click(others)
    expect(others).toHaveAttribute('aria-expanded', 'true')
    expect(within(today).getByRole('link', { name: /^該提醒業主 2 件\s?張宅/ })).toHaveAttribute('href', '/cases/3#waiting-client')
    const list = screen.getByRole('region', { name: '案件清單' })
    expect(within(list).getAllByRole('link').map((card) => card.querySelector('.group__title')?.textContent)).toEqual(['林宅', '陳宅', '張宅'])
  })

  it('shows no reminder row when no case needs a reminder', async () => {
    stubApi([makeCase(2, '陳宅', 0)], {})
    renderPage()
    await screen.findByText('陳宅')
    expect(screen.queryByText(/^該提醒業主/)).toBeNull()
    expect(screen.queryByRole('button', { name: /LINE 提醒業主/ })).toBeNull()
  })

  it('prepares the LINE reminder for the one due document and records it on the second tap', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-15T04:00:00Z'))
    const fetchMock = stubApi([makeCase(1, '林宅', 1)], { 1: [meeting, { ...meeting, targetId: 42, waitingDays: 1 }] })
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'LINE 提醒業主：林宅' }))
    const send = await screen.findByRole('link', { name: '準備好了，傳 LINE 提醒業主' })
    const href = decodeURIComponent(send.getAttribute('href') ?? '')
    expect(href).toContain('https://line.me/R/share?text=')
    expect(href).toContain('「廚房討論」的會議紀錄')
    expect(href).toContain('/s/m1')
    fireEvent.click(send)
    await vi.waitFor(() => expect(screen.queryByRole('link', { name: /該提醒業主 1 件/ })).toBeNull())
    expect(fetchMock.mock.calls.some(([url, init]) => String(url).includes('/api/meetings/41/reminded') && init?.method === 'POST')).toBe(true)
    expect(screen.queryByRole('link', { name: '準備好了，傳 LINE 提醒業主' })).toBeNull()
  })

  it('opens the case waiting list when the documents due are not exactly one', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-15T04:00:00Z'))
    stubApi([makeCase(1, '林宅', 1)], { 1: [meeting, { ...meeting, targetId: 42 }] })
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'LINE 提醒業主：林宅' }))
    expect((await screen.findByTestId('where')).textContent).toBe('/cases/1#waiting-client')
  })

  it('sends an expired document to the waiting list to be extended instead of reminding first', async () => {
    const expired = makeCase(1, '林宅', 1)
    stubApi([{ ...expired, summary: { ...expired.summary, clientRemindsExpired: 1 } }], {})
    renderPage()
    expect(await screen.findByRole('link', { name: /^1 份已過期，先延長期限\s?林宅/ })).toHaveAttribute('href', '/cases/1#waiting-client')
    expect(screen.queryByRole('button', { name: /LINE 提醒業主/ })).toBeNull()
  })

  it('shows no LINE button for a case with two documents due', async () => {
    stubApi([makeCase(3, '張宅', 2)], {})
    renderPage()
    await screen.findByRole('link', { name: /^該提醒業主 2 件\s?張宅/ })
    expect(screen.queryByRole('button', { name: /LINE 提醒業主/ })).toBeNull()
  })
})

describe('CaseListPage today tasks', () => {
  const withSummary = (id: number, name: string, summary: Partial<Case['summary']>) => ({ ...makeCase(id, name, 0), summary: { ...makeCase(id, name, 0).summary, ...summary } })

  afterEach(() => vi.unstubAllGlobals())

  it('puts what to chase today on top and the backup reminder below it', async () => {
    const billing = withSummary(1, '林宅', { billingReady: 1, payablesDue: 1, payablesDueAmount: 20000, payablesDueOn: '2026-12-10' })
    const claims = (id: number, name: string) => ({ ...makeCase(id, name, 0), summary: { ...makeCase(id, name, 0).summary, pendingCrewClaims: 1 } })
    stubApi([billing, claims(2, '陳宅'), claims(3, '張宅')], {}, {
      '/api/payables/due': [{ expenseId: 1, caseId: 1, caseName: '林宅', payee: '阿明', trade: '水電', amount: 20000, spentOn: '', paidOn: '', note: '', expectedPayOn: '2026-12-10', dueOn: '2026-12-10' }],
      '/api/backup': { lastExportAt: null, lastAutoBackupAt: null, due: true },
    })
    renderPage()
    const today = await screen.findByRole('region', { name: '今天要做的事' })
    expect(await within(today).findByRole('link', { name: /該付 阿明 NT\$ 20,000（/ })).toHaveAttribute('href', '/money#payables')
    expect(await within(today).findByRole('link', { name: /可以請款 1 期/ })).toHaveAttribute('href', '/cases/1?tab=payments#billing-due')
    const backup = await screen.findByRole('link', { name: '下載備份' })
    expect(today.compareDocumentPosition(backup) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

    expect(within(today).getByRole('link', { name: /^師傅請款待核對 2 筆\s?先看陳宅/ })).toHaveAttribute('href', '/cases/2?tab=expenses#crew-claims')
    fireEvent.click(within(today).getByRole('button', { name: '共 2 案：師傅請款待核對 2 筆' }))
    expect(within(today).getByRole('link', { name: /^師傅請款待核對 1 筆\s?張宅/ })).toHaveAttribute('href', '/cases/3?tab=expenses#crew-claims')
    const cards = within(screen.getByRole('region', { name: '案件清單' })).getAllByRole('link')
    expect(cards[0]).toHaveTextContent('先處理 2 項')
    expect(cards[1]).toHaveTextContent('其他 1 種提醒')
  })

  it('keeps the first backup and the invitation for new clients below the cases while working', async () => {
    stubApi([makeCase(1, '林宅', 0)], {}, { '/api/backup-status': { lastExportAt: null, lastAutoBackupAt: null, due: true }, '/api/leads': [] })
    renderPage()
    const backup = await screen.findByRole('link', { name: '下載備份' })
    const invite = await screen.findByRole('link', { name: /^傳需求調查給新客/ })
    const list = screen.getByRole('region', { name: '案件清單' })
    expect(list.compareDocumentPosition(backup) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(list.compareDocumentPosition(invite) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('warns above the cases when automatic backups stop succeeding', async () => {
    stubApi([makeCase(1, '林宅', 0)], {}, { '/api/backup-status': { lastExportAt: null, lastAutoBackupAt: '2026-12-08T23:00:00Z', due: false, autoBackupHealth: 'stale', autoBackupDaysWithoutSuccess: 3, lastAutoBackupFailure: null } })
    renderPage()
    const warning = await screen.findByText('自動備份已經 3 天沒有成功，請檢查排程或先手動下載備份')
    expect(warning.compareDocumentPosition(screen.getByRole('region', { name: '案件清單' })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.getByRole('link', { name: '看備份' })).toHaveAttribute('href', '/studio/backup')
  })

  it('reminds about overpayments owed, including archived cases', async () => {
    const owed = { ...makeCase(1, '林宅', 0), summary: { ...makeCase(1, '林宅', 0).summary, contractTotal: 2655000, paidTotal: 2764998, refundedTotal: 0, overpaymentDue: 109998 } }
    stubApi([owed], {}, { '/api/overpayments': { total: 109998, items: [{ caseId: 5, caseName: '陳宅', amount: 109998, archived: true }] } })
    renderPage()
    const today = await screen.findByRole('region', { name: '今天要做的事' })
    expect(await within(today).findByRole('link', { name: /^溢收待退 1 案/ })).toHaveAttribute('href', '/cases/5/settlement#client-refunds')
  })

  it('keeps counts on the cards: what to do first, what waits on the client and the rest', async () => {
    stubApi([
      withSummary(1, '林宅', { pendingCrewClaims: 2, openPunchItems: 1 }),
      withSummary(2, '陳宅', { billingReady: 1, clientTodos: 12, clientRemindsDue: 4, pendingCrewClaims: 1, confirmedQuoteTotal: 100000, contractTotal: 100000 }),
      withSummary(3, '張宅', { clientTodos: 3 }),
    ], {})
    renderPage()
    const today = await screen.findByRole('region', { name: '今天要做的事' })
    const cards = within(screen.getByRole('region', { name: '案件清單' })).getAllByRole('link')
    const badges = (card: HTMLElement) => [...card.querySelectorAll('.badge')].map((badge) => badge.textContent)
    expect(cards.map(badges)).toEqual([['先處理 1 項', '等業主 12 件', '其他 1 種提醒'], ['其他 2 種提醒'], ['等業主 3 件']])
    expect(cards[0]).toHaveTextContent('待開工')
    expect(cards[1]).toHaveTextContent('報價中')
    expect(within(today).getByRole('link', { name: /^該提醒業主 4 件\s?陳宅/ })).toBeInTheDocument()
  })

  it('still marks an archived case that owes the client a refund', async () => {
    stubApi([{ ...withSummary(5, '陳宅', { overpaymentDue: 4000 }), archivedAt: '2026-12-10T00:00:00Z' }], {})
    renderPage('/?archived=true')
    expect(await screen.findByRole('link', { name: /^陳宅.*其他 1 種提醒$/ })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: '今天要做的事' })).toBeNull()
  })

  it('says each thing once: a claim listed above is in neither the case card nor the recent replies', async () => {
    const claim = { kind: 'crew_claim', caseId: 1, caseName: '林宅', title: '木作 NT$ 6,000', by: '阿德', at: '2026-12-10T03:00:00Z', detail: '', nextTrade: null }
    const signed = { ...claim, kind: 'quote_confirmed', title: '第 1 版報價', by: '林小姐' }
    stubApi([withSummary(1, '林宅', { pendingCrewClaims: 1 })], {}, { '/api/activity': [claim, signed] })
    renderPage()
    expect(await screen.findByText('林小姐 確認了 第 1 版報價')).toBeInTheDocument()
    expect(screen.getAllByText(/師傅請款/)).toHaveLength(1)
    expect(screen.queryByText(/木作 NT\$ 6,000/)).toBeNull()
  })

  it('hides the card when nothing is due', async () => {
    stubApi([makeCase(1, '林宅', 0)], {})
    renderPage()
    await screen.findByText('林宅')
    expect(screen.queryByRole('region', { name: '今天要做的事' })).toBeNull()
  })

  it('lists drawings waiting on the client and day-rate wages not yet recorded, each opening its own place', async () => {
    stubApi([
      withSummary(1, '林宅', { clientRemindsDue: 1, drawingRemindsDue: 1, unpaidLabor: 1, unpaidLaborAmount: 5000, unpaidLaborScheduleId: 9 }),
      withSummary(2, '陳宅', { clientRemindsDue: 1, drawingRemindsDue: 1 }),
      withSummary(3, '張宅', { feedbackDue: 1 }),
    ], {})
    renderPage()
    const today = await screen.findByRole('region', { name: '今天要做的事' })
    expect(within(today).queryByText(/^該提醒業主/)).toBeNull()
    fireEvent.click(within(today).getByRole('button', { name: '共 2 案：圖面該提醒業主確認 2 份' }))
    expect(within(today).getAllByRole('link', { name: /^圖面該提醒業主確認 1 份/ }).map((link) => link.getAttribute('href'))).toEqual(['/cases/1?tab=documents', '/cases/2?tab=documents'])
    fireEvent.click(within(today).getByRole('button', { name: /^其他提醒 2 件/ }))
    expect(within(today).getByRole('link', { name: /點工還沒記工資 1 位/ })).toHaveAttribute('href', '/cases/1?tab=schedule#schedule-9')
    expect(within(today).getByRole('link', { name: /驗收滿 7 天還沒留回饋 1 案/ })).toHaveAttribute('href', '/cases/3?tab=punch#case-feedback')
  })

  it('says that finished cases are in the archive and opens all of it', async () => {
    const done = (id: number) => ({ ...makeCase(id, `舊案${id}`, 0), acceptedAt: '2026-10-01T00:00:00Z', archivedAt: '2026-11-01T00:00:00Z' })
    const dropped = { ...makeCase(23, '沒談成', 0), archivedAt: '2026-11-01T00:00:00Z' }
    stubApi([1, 2, 3, 4].map((id) => makeCase(id, `林宅${id}`, 0)), {}, { archived: [done(21), done(22), dropped] })
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: '設計中' }))
    expect(screen.getByRole('link', { name: '排在一起看，誰會拖到開工 ›' })).toHaveAttribute('href', '/design-board')
    fireEvent.click(screen.getByRole('button', { name: '已完工' }))
    expect(screen.queryByRole('link', { name: '排在一起看，誰會拖到開工 ›' })).not.toBeInTheDocument()
    expect(await screen.findByText('已完工的 2 案都在「已封存」。')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '看已封存案件' }))
    expect(await screen.findByText('沒談成')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: '已封存案件' })).toBeInTheDocument()
  })
})
