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
      changeWaitingDays: null, clientRemindsDue,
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
    if (url.match(/\/api\/cases(\?|$)/)) {
      return Promise.resolve(jsonResponse(cases))
    }
    const extraKey = Object.keys(extra).find((key) => url.includes(key))
    if (extraKey) {
      return Promise.resolve(jsonResponse(extra[extraKey]))
    }
    if (url.includes('/api/day-reminders')) {
      return Promise.resolve(jsonResponse({ crews: [], appointments: [], crewRequests: [] }))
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

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/']}>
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

  it('filters the list from the today row without a separate reminder chip', async () => {
    stubApi([makeCase(1, '林宅', 1), makeCase(2, '陳宅', 0), makeCase(3, '張宅', 2)], {})
    renderPage()
    const today = await screen.findByRole('region', { name: '今天要做的事' })
    const row = within(today).getByRole('button', { name: /^該提醒業主 2 案/ })
    expect(screen.queryByRole('group', { name: '快速篩選' })).toBeNull()
    expect(screen.getByRole('link', { name: /^陳宅/ })).toBeTruthy()
    fireEvent.click(row)
    expect(row.getAttribute('aria-pressed')).toBe('true')
    expect(screen.queryByRole('link', { name: /^陳宅/ })).toBeNull()
    expect(screen.getByRole('link', { name: /^林宅/ })).toBeTruthy()
    expect(screen.getByRole('link', { name: /^張宅/ })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '該提醒業主 ✕' }))
    expect(screen.getByRole('link', { name: /^陳宅/ })).toBeTruthy()
  })

  it('brings the filtered cases into view with the focus on their heading, and goes back to the tapped row', async () => {
    const scrolled = vi.fn()
    const original = Element.prototype.scrollIntoView
    Element.prototype.scrollIntoView = function (options) {
      scrolled(this.textContent, options)
    }
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('reduce') }))
    try {
      stubApi([makeCase(1, '林宅', 1), makeCase(2, '陳宅', 0), makeCase(3, '張宅', 2)], {})
      renderPage()
      const row = await screen.findByRole('button', { name: /^該提醒業主 2 案/ })
      expect(scrolled).not.toHaveBeenCalled()
      fireEvent.click(row)
      const heading = screen.getByRole('heading', { name: '該提醒業主 2 案' })
      expect(scrolled).toHaveBeenLastCalledWith('該提醒業主 2 案', { block: 'start', behavior: 'auto' })
      expect(document.activeElement).toBe(heading)
      fireEvent.click(screen.getByRole('button', { name: '看全部案件' }))
      expect(screen.getByRole('link', { name: /^陳宅/ })).toBeTruthy()
      expect(document.activeElement).toBe(screen.getByRole('button', { name: /^該提醒業主 2 案/ }))
    } finally {
      Element.prototype.scrollIntoView = original
    }
  })

  it('shows no reminder row when no case needs a reminder', async () => {
    stubApi([makeCase(2, '陳宅', 0)], {})
    renderPage()
    await screen.findByText('陳宅')
    expect(screen.queryByText(/該提醒業主/)).toBeNull()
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
    await vi.waitFor(() => expect(screen.queryByRole('link', { name: /該提醒業主 1 案/ })).toBeNull())
    expect(fetchMock.mock.calls.some(([url, init]) => String(url).includes('/api/meetings/41/reminded') && init?.method === 'POST')).toBe(true)
    expect(screen.queryByRole('link', { name: '準備好了，傳 LINE 提醒業主' })).toBeNull()
    expect(screen.queryByText('該提醒業主（1 份）')).toBeNull()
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
    expect(await screen.findByRole('link', { name: '已過期，先延長期限：林宅' })).toHaveAttribute('href', '/cases/1#waiting-client')
    expect(screen.queryByRole('button', { name: /LINE 提醒業主/ })).toBeNull()
  })

  it('shows no LINE button on a card with two documents due', async () => {
    stubApi([makeCase(3, '張宅', 2)], {})
    renderPage()
    await screen.findByRole('link', { name: /^張宅/ })
    expect(screen.queryByRole('button', { name: /LINE 提醒業主/ })).toBeNull()
  })
})

describe('CaseListPage today tasks', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('puts what to chase today on top and the backup reminder below it', async () => {
    const billing = { ...makeCase(1, '林宅', 0), summary: { ...makeCase(1, '林宅', 0).summary, billingReady: 1 } }
    const claims = (id: number, name: string) => ({ ...makeCase(id, name, 0), summary: { ...makeCase(id, name, 0).summary, pendingCrewClaims: 1 } })
    stubApi([billing, claims(2, '陳宅'), claims(3, '張宅')], {}, {
      '/api/payables/due': [{ expenseId: 1, caseId: 1, caseName: '林宅', payee: '阿明', trade: '水電', amount: 20000, spentOn: '', paidOn: '', note: '', expectedPayOn: '2026-12-10', dueOn: '2026-12-10' }],
      '/api/backup': { lastExportAt: null, lastAutoBackupAt: null, due: true },
    })
    renderPage()
    const today = await screen.findByRole('region', { name: '今天要做的事' })
    expect(await within(today).findByRole('link', { name: /該付 阿明 NT\$ 20,000（/ })).toHaveAttribute('href', '/money#payables')
    expect(within(today).getByRole('link', { name: /可以請款 1 期/ })).toHaveAttribute('href', '/cases/1?tab=payments')
    const backup = await screen.findByRole('link', { name: '下載備份' })
    expect(today.compareDocumentPosition(backup) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

    fireEvent.click(within(today).getByRole('button', { name: /^師傅請款待核對 2 筆/ }))
    expect(screen.queryByRole('link', { name: /^林宅/ })).toBeNull()
    expect(screen.getByRole('link', { name: /^陳宅/ })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '師傅請款待核對 ✕' }))
    expect(await screen.findByRole('link', { name: /^林宅/ })).toBeTruthy()
  })

  it('reminds about overpayments owed, including archived cases, and flags the case card', async () => {
    const owed = { ...makeCase(1, '林宅', 0), summary: { ...makeCase(1, '林宅', 0).summary, contractTotal: 2655000, paidTotal: 2764998, refundedTotal: 0, overpaymentDue: 109998 } }
    stubApi([owed], {}, { '/api/overpayments': { total: 109998, items: [{ caseId: 5, caseName: '陳宅', amount: 109998, archived: true }] } })
    renderPage()
    const today = await screen.findByRole('region', { name: '今天要做的事' })
    expect(await within(today).findByRole('link', { name: /^溢收待退 1 案/ })).toHaveAttribute('href', '/cases/5/settlement#client-refunds')
    expect(screen.getByText('溢收 NT$ 109,998 待退', { selector: '.badge' })).toBeInTheDocument()
  })

  it('says on each card why it is listed, opens that place and does not repeat the reason as a tag', async () => {
    const withSummary = (id: number, name: string, summary: Partial<Case['summary']>) => ({ ...makeCase(id, name, 0), summary: { ...makeCase(id, name, 0).summary, ...summary } })
    stubApi([
      withSummary(1, '林宅', { pendingCrewClaims: 2, openPunchItems: 1 }),
      withSummary(2, '陳宅', { pendingCrewClaims: 1, confirmedQuoteTotal: 100000, contractTotal: 100000 }),
    ], {})
    renderPage()
    const today = await screen.findByRole('region', { name: '今天要做的事' })
    const card = () => screen.getByRole('link', { name: /^林宅/ })
    expect(card()).toHaveTextContent('報價中')
    expect(screen.getByRole('link', { name: /^陳宅/ })).toHaveTextContent('施工中')
    expect(within(card()).getByText('師傅請款待核對 2 筆')).toHaveClass('badge')

    fireEvent.click(within(today).getByRole('button', { name: /^師傅請款待核對 3 筆/ }))

    expect(within(card()).getByText('師傅請款待核對 2 筆')).toHaveClass('case-card__reason')
    expect(within(card()).getByText('驗收缺失 1 項')).toHaveClass('badge')
    expect(card()).toHaveAttribute('href', '/cases/1?tab=expenses#crew-claims')
    expect(card()).toHaveTextContent('報價中')
    expect(screen.getByRole('heading', { name: '師傅請款待核對 2 案' })).toBeInTheDocument()
  })

  it('hides the card when nothing is due', async () => {
    stubApi([makeCase(1, '林宅', 0)], {})
    renderPage()
    await screen.findByText('林宅')
    expect(screen.queryByRole('region', { name: '今天要做的事' })).toBeNull()
  })

  it('filters cases by drawings waiting on the client and by day-rate wages not yet recorded', async () => {
    const withSummary = (id: number, name: string, summary: Partial<Case['summary']>) => ({ ...makeCase(id, name, 0), summary: { ...makeCase(id, name, 0).summary, ...summary } })
    stubApi([
      withSummary(1, '林宅', { clientRemindsDue: 1, drawingRemindsDue: 1, unpaidLabor: 1, unpaidLaborAmount: 5000, unpaidLaborScheduleId: 9 }),
      withSummary(2, '陳宅', { clientRemindsDue: 1, drawingRemindsDue: 1 }),
      withSummary(3, '張宅', { feedbackDue: 1 }),
    ], {})
    renderPage()
    const today = await screen.findByRole('region', { name: '今天要做的事' })
    expect(within(today).queryByRole('button', { name: /該提醒業主/ })).toBeNull()
    expect(within(today).getByRole('link', { name: /點工還沒記工資 1 位/ })).toHaveAttribute('href', '/cases/1?tab=schedule#schedule-9')
    expect(within(today).getByRole('link', { name: /驗收滿 7 天還沒留回饋 1 案/ })).toHaveAttribute('href', '/cases/3?tab=punch#case-feedback')
    fireEvent.click(within(today).getByRole('button', { name: /^圖面等業主確認 2 份/ }))
    expect(screen.queryByRole('link', { name: /^張宅/ })).toBeNull()
    expect(screen.getByRole('link', { name: /^陳宅/ })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '圖面等業主確認 ✕' }))
    expect(await screen.findByRole('link', { name: /^張宅/ })).toBeTruthy()
  })
})
