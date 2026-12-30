import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import CaseDetailPage from './CaseDetailPage.tsx'
import { lazyCaseTabs, ScheduleTab } from '../components/case/lazyTabs.ts'
import { settleEffects } from '../test/settle.ts'

const caseData = {
  id: 1,
  name: '王宅',
  clientName: '王先生',
  clientPhone: '',
  address: '',
  areaPing: 0,
  needsPermit: false,
  permitStage: '',
  notes: '',
  warrantyStart: '',
  warrantyMonths: 12,
  startOn: '',
  finishOn: '',
  siteRules: '',
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
  archivedAt: null,
  acceptedAt: null,
  acceptedBy: '',
  acceptanceSigned: false,
  warranty: null,
  summary: {
    confirmedQuoteTotal: 0,
    approvedChangeTotal: 0,
    pendingChangeTotal: 0,
    contractTotal: 0,
    changeOrderPercent: 0,
    changeOrderWarning: false,
    paidTotal: 0,
    overduePaymentsCount: 0,
    signedDocumentsCount: 0,
    openPunchItems: 0,
    pendingSelections: 0,
    quoteWaitingDays: null,
  },
}

const wholeCaseOnQuotes = { pathname: '/cases/1', search: '?tab=quotes', state: { whole: 'head' } }

const blankOverview = {
  firstMeeting: { asked: 17, settled: 0, answered: 0 },
  final: { open: [], unsigned: [], settled: [], absent: ['needs', 'drawings', 'selections', 'outlets', 'cabinets', 'sizes'] },
  nextVisit: null,
  meetings: 0,
  meetingsWaiting: 0,
  agreement: null,
  steps: { total: 0, finished: 0 },
  measuredSpaces: 0,
  surfaceSpaces: 0,
  surfaceSpacesUnchosen: 0,
  furnishings: { total: 0, ready: 0, needsStyle: 0 },
  spaces: 0,
}

describe('CaseDetailPage', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView')
  })

  it('goes back to the agenda it was opened from, also after another tab', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input)
        const body = url.endsWith('/api/cases/1') ? caseData : url.endsWith('/material-orders') ? { orders: [], trades: [] } : url.endsWith('/client-items') ? { items: [], progressToken: '', trades: [] } : []
        return Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }))
      }),
    )
    render(
      <MemoryRouter initialEntries={['/cases/1?via=agenda&tab=selections']}>
        <Routes>
          <Route path="/cases/:caseId" element={<CaseDetailPage />} />
        </Routes>
      </MemoryRouter>,
    )
    expect(await screen.findByRole('tab', { name: '設計' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '返回' })).toHaveAttribute('href', '/cases/1/agenda?view=record')
    fireEvent.click(screen.getByRole('tab', { name: '報價變更' }))
    expect(screen.getByRole('link', { name: '返回' })).toHaveAttribute('href', '/cases/1/agenda?view=record')
    await settleEffects()
  })

  it('offers no close button when the linked section has nothing left in it', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const body = String(input).endsWith('/api/cases/1') ? caseData : []
        return Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }))
      }),
    )
    render(
      <MemoryRouter initialEntries={['/cases/1?tab=quotes#crew-requests']}>
        <Routes>
          <Route path="/cases/:caseId" element={<CaseDetailPage />} />
        </Routes>
      </MemoryRouter>,
    )

    await screen.findByRole('heading', { name: '王宅' })
    await settleEffects()
    expect(screen.queryByRole('button', { name: /^收起/ })).not.toBeInTheDocument()
  })

  it('opens the client progress link from the top of the case in the design stage and from the site logs', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const body = init?.method === 'POST' ? { token: 'tok' } : String(input).endsWith('/api/cases/1') ? caseData : []
        return Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }))
      }),
    )
    render(
      <MemoryRouter initialEntries={[wholeCaseOnQuotes]}>
        <Routes>
          <Route path="/cases/:caseId" element={<CaseDetailPage />} />
        </Routes>
      </MemoryRouter>,
    )
    fireEvent.click(await screen.findByRole('button', { name: '業主進度連結' }))
    const line = await screen.findByRole('link', { name: '傳到 LINE' })
    expect(decodeURIComponent(line.getAttribute('href') ?? '')).toContain('目前進度和要您確認的項目都在這裡')
    fireEvent.click(screen.getByRole('button', { name: '關閉' }))
    expect(screen.queryByRole('link', { name: '傳到 LINE' })).toBeNull()

    fireEvent.click(screen.getByRole('tab', { name: /工地/ }))
    fireEvent.click(await screen.findByRole('button', { name: /^更多/ }))
    fireEvent.click(await screen.findByRole('button', { name: '傳進度連結' }))
    expect(await screen.findByRole('link', { name: '傳到 LINE' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /進度連結/ })).toBeNull()
  })

  it.each(['schedule', 'logs'])('leads from %s to the final design overview', async (view) => {
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => Promise.resolve(new Response(JSON.stringify(String(input).endsWith('/api/cases/1') ? caseData : String(input).endsWith('/appointments') ? { appointments: [], progressToken: '' } : String(input).endsWith('/move-in') ? { shown: false, items: [], progressToken: '' } : []), { status: 200, headers: { 'Content-Type': 'application/json' } }))))
    render(
      <MemoryRouter initialEntries={[`/cases/1?tab=${view}`]}>
        <Routes>
          <Route path="/cases/:caseId" element={<CaseDetailPage />} />
        </Routes>
      </MemoryRouter>,
    )
    const tools = await screen.findByRole('group', { name: '工地工具' })
    expect([...tools.children].map((tool) => tool.textContent)).toEqual(['到場清單', '圖面', '選材叫料', '本週進度', '更多'])
    fireEvent.click(within(tools).getByRole('button', { name: '更多' }))
    expect(await screen.findByRole('link', { name: /^定案總覽/ })).toHaveAttribute('href', `/cases/1/final?from=${view}`)
    expect(screen.getByRole('link', { name: /^印施工單/ })).toHaveAttribute('href', `/cases/1/wall?from=${view}`)
    expect(screen.getByRole('link', { name: /^給鄰居的施工公告/ })).toHaveAttribute('href', '/cases/1/notice')
  })

  it('compares the client budget with the latest quote and links to it', async () => {
    const budgeted = { ...caseData, budget: 1_000_000, budgetQuote: { quoteId: 8, version: 2, status: 'sent', total: 1_150_000, taxRate: 5 } }
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const body = String(input).endsWith('/api/cases/1') ? budgeted : []
        return Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }))
      }),
    )
    render(
      <MemoryRouter initialEntries={[wholeCaseOnQuotes]}>
        <Routes>
          <Route path="/cases/:caseId" element={<CaseDetailPage />} />
        </Routes>
      </MemoryRouter>,
    )

    const line = await screen.findByRole('region', { name: /業主預算比較/ })
    await settleEffects()
    expect(line).toHaveAttribute('data-state', 'over')
    expect(line).toHaveTextContent('第 2 版報價（含稅） NT$ 1,150,000')
    expect(line).toHaveTextContent('超出 NT$ 150,000（15%）')
    expect(within(line).getByRole('link', { name: /看這版報價/ })).toHaveAttribute('href', '/quotes/8?case=1')
  })

  it('compares the budget with the contract including signed change orders once a quote is confirmed', async () => {
    const contracted = {
      ...caseData,
      budget: 1_000_000,
      budgetQuote: { quoteId: 8, version: 2, status: 'confirmed', total: 900_000, taxRate: 0, pendingChangeCount: 2 },
      summary: { ...caseData.summary, designPaidTotal: 30_000, confirmedQuoteTotal: 900_000, approvedChangeTotal: 80_000, contractTotal: 980_000, pendingChangeTotal: 31_500 },
    }
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const body = String(input).endsWith('/api/cases/1') ? contracted : []
        return Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }))
      }),
    )
    HTMLElement.prototype.scrollIntoView = vi.fn()
    render(
      <MemoryRouter initialEntries={[wholeCaseOnQuotes]}>
        <Routes>
          <Route path="/cases/:caseId" element={<CaseDetailPage />} />
        </Routes>
      </MemoryRouter>,
    )

    const line = await screen.findByRole('region', { name: /業主預算比較/ })
    await settleEffects()
    expect(line).toHaveAttribute('data-state', 'within')
    expect(line).toHaveTextContent('合約（含已簽變更單） NT$ 980,000')
    expect(line).toHaveTextContent('還剩 NT$ 20,000')
    expect(line).toHaveTextContent('另有 2 張待簽變更單 +NT$ 31,500')
    expect(screen.getByRole('img', { name: /^已收 NT\$ 0，合約/ })).toBeInTheDocument()
    expect(screen.getByText(/另收設計費/)).toHaveTextContent('另收設計費 NT$ 30,000，不計入工程款和預算')
    expect(within(line).queryByRole('link', { name: /看這版報價/ })).not.toBeInTheDocument()
    fireEvent.click(within(line).getByRole('button', { name: /看變更單/ }))
    await settleEffects()
    expect(screen.getByRole('tab', { name: /報價變更/, selected: true })).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: /^變更單/, pressed: true })).toBeInTheDocument()
  })

  it('shows no budget line when the case has no budget comparison', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const body = String(input).endsWith('/api/cases/1') ? caseData : []
        return Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }))
      }),
    )
    render(
      <MemoryRouter initialEntries={[wholeCaseOnQuotes]}>
        <Routes>
          <Route path="/cases/:caseId" element={<CaseDetailPage />} />
        </Routes>
      </MemoryRouter>,
    )

    await screen.findByRole('tab', { name: '帳務' })
    await settleEffects()
    expect(screen.queryByRole('region', { name: /業主預算比較/ })).toBeNull()
  })

  it('brings the tab bar back into view when a tab is picked, so the new content is not off screen', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const body = String(input).endsWith('/api/cases/1') ? caseData : []
        return Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }))
      }),
    )
    const scrolled: Element[] = []
    HTMLElement.prototype.scrollIntoView = function (this: HTMLElement) {
      scrolled.push(this)
    }
    const { container } = render(
      <MemoryRouter initialEntries={['/cases/1?tab=quotes']}>
        <Routes>
          <Route path="/cases/:caseId" element={<CaseDetailPage />} />
        </Routes>
      </MemoryRouter>,
    )

    const paymentsTab = await screen.findByRole('tab', { name: '帳務' })
    await settleEffects()
    expect(scrolled).toHaveLength(0)

    fireEvent.click(paymentsTab)

    expect(paymentsTab).toHaveAttribute('aria-selected', 'true')
    expect(scrolled).toEqual([container.querySelector('.tabs-anchor')])
  })

  it.each([
    [0, '追加減 NT$ 12,000'],
    [3000, '追加減（含待簽） NT$ 15,000'],
  ])('only mentions pending change orders when some are waiting (pending %i)', async (pending, text) => {
    const withChanges = {
      ...caseData,
      summary: { ...caseData.summary, confirmedQuoteTotal: 100000, contractTotal: 112000, approvedChangeTotal: 12000, pendingChangeTotal: pending, changeOrderPercent: 12 },
    }
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const body = String(input).endsWith('/api/cases/1') ? withChanges : []
        return Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }))
      }),
    )
    render(
      <MemoryRouter initialEntries={[wholeCaseOnQuotes]}>
        <Routes>
          <Route path="/cases/:caseId" element={<CaseDetailPage />} />
        </Routes>
      </MemoryRouter>,
    )
    const line = await screen.findByText(/^追加減/)
    expect(line.textContent?.startsWith(text)).toBe(true)
  })

  it('shows the same stage line the client sees near the top of the case', async () => {
    const stage = {
      phase: 'working',
      current: [{ trade: '水電', startsOn: '2026-12-16', endsOn: '2026-12-18' }],
      next: [{ trade: '泥作', startsOn: '2026-12-19', endsOn: '2026-12-21' }],
      percent: 35,
    }
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const body = String(input).endsWith('/api/cases/1') ? { ...caseData, stage } : []
        return Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }))
      }),
    )
    render(
      <MemoryRouter initialEntries={[wholeCaseOnQuotes]}>
        <Routes>
          <Route path="/cases/:caseId" element={<CaseDetailPage />} />
        </Routes>
      </MemoryRouter>,
    )

    expect(await screen.findByLabelText('工程階段')).toHaveTextContent('目前：水電進行中・下一步：泥作 12/19・約 35%')
  })

  it('replaces the design label and the payment hint with the design stage block until the case is archived', async () => {
    const inDesign = { ...caseData, stage: { phase: 'not_started', current: [], next: [], design: 'talking' }, designStage: { steps: [{ key: 'meet', state: 'todo' }], next: 'meet' } }
    let served: object = inDesign
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const body = String(input).endsWith('/api/cases/1') ? served : []
        return Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }))
      }),
    )
    const page = (
      <MemoryRouter initialEntries={[wholeCaseOnQuotes]}>
        <Routes>
          <Route path="/cases/:caseId" element={<CaseDetailPage />} />
        </Routes>
      </MemoryRouter>
    )
    const { unmount } = render(page)
    expect(await screen.findByRole('region', { name: '設計階段' })).toHaveTextContent('下一步：約見面')
    expect(screen.queryByLabelText('工程階段')).not.toBeInTheDocument()
    expect(screen.queryByText(/這裡會顯示工程款收款進度/)).not.toBeInTheDocument()
    unmount()

    served = { ...inDesign, archivedAt: '2026-12-01T00:00:00Z' }
    render(page)
    expect(await screen.findByLabelText('工程階段')).toHaveTextContent('目前：了解需求')
    await settleEffects()
    expect(screen.queryByRole('region', { name: '設計階段' })).not.toBeInTheDocument()
  })

  it('replaces the planned start with the acceptance date once the client accepted', async () => {
    const accepted = { ...caseData, startOn: '2026-12-15', finishOn: '2027-03-15', acceptedAt: '2027-03-09T17:00:00Z', stage: { phase: 'accepted', current: [], next: [], percent: 100 } }
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const body = String(input).endsWith('/api/cases/1') ? accepted : []
        return Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }))
      }),
    )
    render(
      <MemoryRouter initialEntries={[wholeCaseOnQuotes]}>
        <Routes>
          <Route path="/cases/:caseId" element={<CaseDetailPage />} />
        </Routes>
      </MemoryRouter>,
    )

    expect(await screen.findByText('已於 2027/3/10 驗收')).toBeInTheDocument()
    expect(screen.queryByText(/預計.*開工/)).toBeNull()
    expect(screen.queryByLabelText('工程階段')).toBeNull()
  })

  it('shows the signed handover with its date near the top of the case', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const body = String(input).endsWith('/api/cases/1') ? { ...caseData, handoverSignedAt: '2026-12-19T02:00:00Z' } : []
        return Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }))
      }),
    )
    render(
      <MemoryRouter initialEntries={[wholeCaseOnQuotes]}>
        <Routes>
          <Route path="/cases/:caseId" element={<CaseDetailPage />} />
        </Routes>
      </MemoryRouter>,
    )

    expect(await screen.findByText('已簽收交屋（2026/12/19）')).toBeInTheDocument()
  })

  it('puts the picked tab first and keeps the case one tap away in its bar', async () => {
    const busy = { ...caseData, clientPhone: '0912-000-111', summary: { ...caseData.summary, openCrewIssues: 1, waitingCrewIssues: 1, openRepairs: 1 } }
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input)
        const body = url.endsWith('/api/cases/1') ? busy : url.endsWith('/design-overview') ? blankOverview : []
        return Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }))
      }),
    )
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined)
    render(
      <MemoryRouter initialEntries={['/cases/1']}>
        <Routes>
          <Route path="/cases/:caseId" element={<CaseDetailPage />} />
        </Routes>
      </MemoryRouter>,
    )
    const overview = () => screen.queryByRole('region', { name: '業主與地點' })
    await screen.findByRole('tab', { name: /^設計/ })
    expect(overview()).toHaveTextContent('報價中')
    fireEvent.click(screen.getByRole('tab', { name: /^設計/ }))
    expect(overview()).toBeNull()
    expect(scrollTo).toHaveBeenCalledWith(0, 0)
    expect(screen.getByRole('heading', { level: 1, name: '王宅' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '電話' })).toHaveAttribute('href', 'tel:0912000111')

    fireEvent.click(screen.getByRole('button', { name: '1 件先處理，打開案件概況' }))
    expect(overview()).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: '這個案件要處理的事' })).getByText(/師傅停下來等你回覆/)).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: /^設計/, selected: true })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('tab', { name: /工地/ }))
    expect(overview()).toBeNull()
    scrollTo.mockRestore()
  })

  it('points the designer to 帳務 when the client reported a transfer that is not overdue', async () => {
    HTMLElement.prototype.scrollIntoView = () => {}
    const reported = { ...caseData, summary: { ...caseData.summary, pendingTransferReports: 2 } }
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const body = String(input).endsWith('/api/cases/1') ? reported : String(input).includes('/payments') ? { milestones: [], designFees: [], advances: [] } : []
        return Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }))
      }),
    )
    render(
      <MemoryRouter initialEntries={[wholeCaseOnQuotes]}>
        <Routes>
          <Route path="/cases/:caseId" element={<CaseDetailPage />} />
        </Routes>
      </MemoryRouter>,
    )

    expect(await screen.findByText('業主已回報匯款，等你確認（2 筆）')).toBeInTheDocument()
    const paymentsTab = screen.getByRole('tab', { name: /帳務/ })
    expect(paymentsTab).toContainElement(screen.getByLabelText('先處理：業主已回報匯款，等你確認（2 筆）'))
    fireEvent.click(screen.getByRole('button', { name: /^業主已回報匯款/ }))
    expect(paymentsTab).toHaveAttribute('aria-selected', 'true')
    expect(screen.queryByText('業主已回報匯款，等你確認（2 筆）')).not.toBeInTheDocument()
  })

  it('folds a busy case down to the three most urgent alerts, says how many of the rest are urgent, and opens them on demand', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-15T02:00:00Z') })
    const busy = {
      ...caseData,
      needsPermit: true,
      acceptedAt: null,
      warranty: null,
      summary: { ...caseData.summary, confirmedQuoteTotal: 500000, contractTotal: 500000, waitingCrewIssues: 1, openCrewIssues: 1, overduePaymentsCount: 1, pendingTransferReports: 1, paymentOverdueDays: 5, overpaymentDue: 3000, changeOrderWarning: true, todosDue: 1, openCrewRequests: 1, nextCrewRequest: { item: 'PVC 管', quantity: '20 支', neededOn: '2026-12-16' }, pendingCrewClaims: 1, clientTodos: 2, clientRemindsDue: 2, changeReplyOverdue: 1 },
    }
    const bodies: Record<string, unknown> = {
      '/api/cases/1': busy,
      '/client-todos': [
        { kind: 'quote', targetId: 2, title: '報價單 第 2 版', amount: 500000, dueOn: '2026-12-20', overdue: false, waitingDays: 4 },
        { kind: 'payment', targetId: 3, title: '第 1 期', amount: 90000, dueOn: '2026-12-10', overdue: true, waitingDays: 12 },
        { kind: 'change_order', targetId: 4, title: '#1 插座', amount: 3000, dueOn: '2026-12-05', overdue: true, waitingDays: 12 },
      ],
      '/crew-requests': [
        { id: 7, caseId: 1, crewAssignmentId: 1, trade: '水電', crewName: '阿明', requester: '阿明', item: 'PVC 管', quantity: '20 支', neededOn: '2026-12-16', status: 'open', reply: '', photoIds: [], createdAt: '2026-12-14T02:00:00Z' },
      ],
      '/crew-claims': [
        { id: 8, caseId: 1, crewAssignmentId: 1, trade: '水電', crewName: '阿明', claimant: '阿明', amount: 6000, description: '第一期', status: 'pending', photoIds: [], createdAt: '2026-12-14T02:00:00Z', returnReason: '' },
      ],
      '/todos': [{ id: 5, caseId: 1, caseName: '王宅', title: '問磁磚', dueOn: '2026-12-15', forClient: false, createdAt: '', doneAt: null, clientDoneBy: '', clientReply: '', clientPhotoIds: [], designerAckAt: null, designerAckNote: '' }],
    }
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const path = Object.keys(bodies).find((suffix) => String(input).endsWith(suffix))
        return Promise.resolve(new Response(JSON.stringify(path ? bodies[path] : []), { status: 200, headers: { 'Content-Type': 'application/json' } }))
      }),
    )
    try {
      render(
        <MemoryRouter initialEntries={[wholeCaseOnQuotes]}>
          <Routes>
            <Route path="/cases/:caseId" element={<CaseDetailPage />} />
          </Routes>
        </MemoryRouter>,
      )
      const alerts = await screen.findByRole('region', { name: '這個案件要處理的事' })
      const more = await within(alerts).findByRole('button', { name: /^還有 8 件，3 件要先處理/ })
      const titles = () => [...alerts.querySelectorAll('.case-alert__title')].map((title) => title.textContent)
      expect(titles()).toEqual(['師傅停下來等你回覆 1 件', 'PVC 管（20 支）', '待辦：問磁磚'])
      expect(screen.queryByRole('region', { name: '師傅要的東西' })).toBeNull()

      fireEvent.click(more)
      expect(titles()).toHaveLength(11)
      expect(titles().slice(3)).toEqual(['業主已回報匯款，等你確認', '等業主簽變更單', '請款逾期未付 1 筆', '溢收 NT$ 3,000 待退', '師傅請款 1 筆', '等業主確認報價', '此案需申請室內裝修許可，還沒送審。取得施工許可前不可開工。', '追加減已超過原報價 20%'])

      fireEvent.click(within(alerts).getByRole('button', { name: /^PVC 管/ }))
      const requests = screen.getByRole('region', { name: '師傅要的東西' })
      expect(within(requests).getByRole('button', { name: '已處理' })).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: '收起師傅要的東西' }))
      expect(screen.queryByRole('region', { name: '師傅要的東西' })).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it.each([
    ['crew-requests', '師傅要的東西'],
    ['crew-claims', '師傅請款'],
  ])('opens the folded section named in the link (#%s)', async (anchor, name) => {
    const records = {
      '/crew-requests': [{ id: 7, caseId: 1, crewAssignmentId: 1, trade: '水電', crewName: '阿明', requester: '阿明', item: 'PVC 管', quantity: '', neededOn: '', status: 'open', reply: '', photoIds: [], createdAt: '2026-12-14T02:00:00Z' }],
      '/crew-claims': [{ id: 8, caseId: 1, crewAssignmentId: 1, trade: '水電', crewName: '阿明', claimant: '阿明', amount: 6000, description: '第一期', status: 'pending', photoIds: [], createdAt: '2026-12-14T02:00:00Z', returnReason: '' }],
    }
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const found = Object.entries(records).find(([suffix]) => String(input).endsWith(suffix))
        return Promise.resolve(new Response(JSON.stringify(String(input).endsWith('/api/cases/1') ? caseData : (found?.[1] ?? [])), { status: 200, headers: { 'Content-Type': 'application/json' } }))
      }),
    )
    const scrolled: string[] = []
    HTMLElement.prototype.scrollIntoView = function (this: HTMLElement) {
      scrolled.push(this.id)
    }
    render(
      <MemoryRouter initialEntries={[`/cases/1?tab=quotes#${anchor}`]}>
        <Routes>
          <Route path="/cases/:caseId" element={<CaseDetailPage />} />
        </Routes>
      </MemoryRouter>,
    )
    expect(await screen.findByRole('region', { name })).toBeInTheDocument()
    await settleEffects()
    await vi.waitFor(() => expect(scrolled).toContain(anchor))
  })

  it.each(['design', 'design-agreement', 'design-steps', 'proposals', 'quotes', 'changes', 'meetings', 'payments', 'expenses', 'deposits', 'logs', 'schedule', 'selections', 'documents', 'punch'])(
    'starts every read of the %s view together with the case, so a slow network costs one round',
    async (tab) => {
      await Promise.all(lazyCaseTabs.map((lazy) => lazy.preload()))
      let releaseCase: () => void = () => undefined
      const caseAnswered = new Promise<void>((done) => {
        releaseCase = done
      })
      const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input)
        if (url.endsWith('/api/cases/1')) {
          await caseAnswered
        }
        const body = url.endsWith('/api/cases/1')
          ? caseData
          : url.endsWith('/design-overview')
          ? blankOverview
          : url.endsWith('/design-steps')
          ? { steps: [], changes: [] }
          : url.endsWith('/payments')
            ? { milestones: [], suggested: [], designFees: [], advances: [], unbilledAdvances: [] }
            : url.endsWith('/appointments')
              ? { appointments: [], progressToken: '' }
              : url.endsWith('/move-in')
                ? { shown: false, items: [], progressToken: '' }
              : url.endsWith('/drawing-set')
                ? { sheets: [], hasTrades: false }
              : url.endsWith('/client-items')
                ? { items: [], progressToken: '', trades: [] }
                : url.endsWith('/material-orders')
                  ? { orders: [], trades: [] }
                  : url.endsWith('/acceptance')
                  ? { holds: [], cancelled: [] }
                  : url.endsWith('/before-after')
                  ? { pairs: [], photos: [] }
                  : url.endsWith('/handover')
                    ? { items: [], signedAt: null, signedBy: '', signed: false, token: '', sharedAt: null, openedAt: null, lastRemindedAt: null, remindCount: 0 }
                    : []
        return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })
      })
      vi.stubGlobal('fetch', fetchMock)
      render(
        <MemoryRouter initialEntries={[`/cases/1?tab=${tab}`]}>
          <Routes>
            <Route path="/cases/:caseId" element={<CaseDetailPage />} />
          </Routes>
        </MemoryRouter>,
      )
      await waitFor(() => expect(fetchMock.mock.calls.length).toBeGreaterThan(1))
      const before = fetchMock.mock.calls.length

      releaseCase()
      await screen.findByRole('tab', { name: /報價/ })
      await settleEffects()

      const late = fetchMock.mock.calls.slice(before).map(([input]) => String(input))
      expect(late).toEqual([])
    },
  )
  it('refreshes 等業主處理 and the case right after a todo is handed to the client', async () => {
    let forClient = false
    const todo = { id: 5, caseId: 1, caseName: '王宅', title: '請挑選浴室磁磚花色', dueOn: '', createdAt: '', doneAt: null, clientDoneBy: '', clientReply: '', clientPhotoIds: [], designerAckAt: null, designerAckNote: '' }
    const caseLoads: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        let body: unknown = []
        if (init?.method === 'PUT') {
          forClient = true
          body = { ...todo, forClient }
        } else if (url.endsWith('/api/cases/1')) {
          caseLoads.push(url)
          body = caseData
        } else if (url.endsWith('/todos')) {
          body = [{ ...todo, forClient }]
        } else if (url.endsWith('/client-todos')) {
          body = forClient ? [{ kind: 'task', targetId: 5, title: todo.title, waitingDays: 0 }] : []
        }
        return Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }))
      }),
    )
    render(
      <MemoryRouter initialEntries={[wholeCaseOnQuotes]}>
        <Routes>
          <Route path="/cases/:caseId" element={<CaseDetailPage />} />
        </Routes>
      </MemoryRouter>,
    )

    const todos = await screen.findByRole('region', { name: '待辦' })
    fireEvent.click(await within(todos).findByRole('button', { name: /^待辦/ }))
    fireEvent.click(within(todos).getByRole('button', { name: '給業主：請挑選浴室磁磚花色' }))

    fireEvent.click(await screen.findByRole('button', { name: /^等業主：請挑選浴室磁磚花色/ }))
    const waiting = await screen.findByRole('region', { name: /等業主處理/ })
    expect(within(waiting).getByText('設計師交辦')).toBeInTheDocument()
    expect(caseLoads).toHaveLength(2)
  })

  it.each([
    ['新客需求調查\n同住成員：大人 2 位\n喜歡的風格：日式無印', true],
    ['', false],
  ])('keeps the client needs folded on the case page (%j)', async (notes, shown) => {
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) =>
        Promise.resolve(new Response(JSON.stringify(String(input).endsWith('/api/cases/1') ? { ...caseData, notes } : []), { status: 200, headers: { 'Content-Type': 'application/json' } })),
      ),
    )
    render(
      <MemoryRouter initialEntries={[wholeCaseOnQuotes]}>
        <Routes>
          <Route path="/cases/:caseId" element={<CaseDetailPage />} />
        </Routes>
      </MemoryRouter>,
    )
    await screen.findByRole('heading', { name: '王宅' })
    await settleEffects()
    const fold = screen.queryByText('業主需求與備註')?.closest('details')
    if (shown) {
      expect(fold).not.toHaveAttribute('open')
      expect(fold).toHaveTextContent('喜歡的風格：日式無印')
    } else {
      expect(fold).toBeUndefined()
    }
  })

  it('opens a case being quoted on the design work, and a design screen leads back to it', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input)
        const body = url.endsWith('/api/cases/1') ? caseData : url.endsWith('/design-overview') ? blankOverview : url.endsWith('/appointments') ? { appointments: [], progressToken: '' } : []
        return Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }))
      }),
    )
    render(
      <MemoryRouter initialEntries={['/cases/1']}>
        <Routes>
          <Route path="/cases/:caseId" element={<CaseDetailPage />} />
        </Routes>
      </MemoryRouter>,
    )
    expect(await screen.findByRole('tab', { name: '設計', selected: true })).toBeInTheDocument()
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual(['設計', '報價變更', '帳務', '工地', '驗收'])
    fireEvent.click(await screen.findByRole('button', { name: /^見面與會議紀錄/ }))
    expect(await screen.findByRole('heading', { name: '見面與會議紀錄' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: '設計', selected: true })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '設計' }))
    expect(await screen.findByRole('region', { name: '見面與約定' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: '見面與會議紀錄' })).toBeNull()
  })

  it('opens the agreements once a quote is signed, on the change orders when the tab is picked', async () => {
    const signed = { ...caseData, summary: { ...caseData.summary, confirmedQuoteTotal: 500000, contractTotal: 500000 } }
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input)
        const body = url.endsWith('/api/cases/1') ? signed : url.endsWith('/design-overview') ? blankOverview : []
        return Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }))
      }),
    )
    render(
      <MemoryRouter initialEntries={['/cases/1']}>
        <Routes>
          <Route path="/cases/:caseId" element={<CaseDetailPage />} />
        </Routes>
      </MemoryRouter>,
    )
    expect(await screen.findByRole('button', { name: '報價單', pressed: true })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('tab', { name: '工地' }))
    fireEvent.click(await screen.findByRole('tab', { name: '報價變更' }))
    expect(await screen.findByRole('button', { name: '變更單', pressed: true })).toBeInTheDocument()
  })

  it('starts loading the tab named in the link before the case data arrives', () => {
    const preload = vi.spyOn(ScheduleTab, 'preload')
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})))
    render(
      <MemoryRouter initialEntries={['/cases/1?tab=schedule']}>
        <Routes>
          <Route path="/cases/:caseId" element={<CaseDetailPage />} />
        </Routes>
      </MemoryRouter>,
    )
    expect(preload).toHaveBeenCalledTimes(1)
    preload.mockRestore()
  })

  it('switches to preloaded tabs without a loading flash', async () => {
    await Promise.all(lazyCaseTabs.map((tab) => tab.preload()))
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) =>
        String(input).endsWith('/api/cases/1')
          ? Promise.resolve(new Response(JSON.stringify(caseData), { status: 200, headers: { 'Content-Type': 'application/json' } }))
          : new Promise(() => {}),
      ),
    )
    render(
      <MemoryRouter initialEntries={['/cases/1?tab=payments']}>
        <Routes>
          <Route path="/cases/:caseId" element={<CaseDetailPage />} />
        </Routes>
      </MemoryRouter>,
    )
    const punchTab = await screen.findByRole('tab', { name: '驗收' })
    expect(document.querySelector('.case-tab-panel')).not.toHaveTextContent('載入中…')
    fireEvent.click(punchTab)
    expect(screen.queryByText('載入中…')).not.toBeInTheDocument()
    expect(document.querySelector('.case-tab-panel')).not.toBeEmptyDOMElement()
  })
})
