import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { todayInTaipei } from '../lib/format.ts'
import { forgetIssuesInvoices } from '../lib/receiptNo.ts'
import type { CrewContact, ReceivablesOverview, StopNotice } from '../api/types.ts'
import ReceivablesPage from './ReceivablesPage.tsx'
import { completeStudio } from '../test/studio.ts'
import { heldServer } from '../test/heldServer.ts'
import { stubScreenWidth } from '../test/wideScreen.ts'
import { settleEffects } from '../test/settle.ts'
import { addDays } from '../lib/dateText.ts'

const overview: ReceivablesOverview = {
  month: '2026-12',
  collectedThisMonth: 150000,
  collectedLastMonth: 300000,
  outstanding: 400000,
  overdue: 400000,
  unbilled: 350000,
  spentThisMonth: 129000,
  spentLastMonth: 80000,
  months: [
    { month: '2026-07', received: 0, spent: 0 },
    { month: '2026-08', received: 120000, spent: 60000 },
    { month: '2026-09', received: 0, spent: 45000 },
    { month: '2026-10', received: 240000, spent: 90000 },
    { month: '2026-11', received: 300000, spent: 80000 },
    { month: '2026-12', received: 150000, spent: 129000 },
  ],
  payables: [{ expenseId: 9, caseId: 1, caseName: '王宅', payee: '阿明', trade: '水電', amount: 30000, spentOn: '2026-12-03', paidOn: '', note: '' }],
  margins: [{ caseId: 1, caseName: '王宅', contractTotal: 1000000, expenseTotal: 200000, estimatedCost: 700000, expectedCost: 750000, unknownTrades: 0, completed: false }],
  receivables: [
    { milestoneId: 2, caseId: 1, caseName: '王宅', name: '第 2 期', amount: 400000, requestedAt: '2026-12-01T02:00:00Z', daysOutstanding: 19, status: 'overdue', dueOn: '2026-12-08', daysOverdue: 12 },
  ],
  retentionDue: [],
  collections: [],
  recentlyPaid: [],
  unbilledCases: [{ caseId: 1, caseName: '王宅', amount: 350000 }],
}

function respond(body: unknown) {
  return Promise.resolve(new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } }))
}

function CurrentLocation() {
  const location = useLocation()
  return <p data-testid="location">{location.pathname + location.search}</p>
}

describe('ReceivablesPage', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('holds the overdue reminder until the bank account it quotes is loaded', async () => {
    const server = heldServer({ 'GET /receivables': { body: overview }, 'GET /studio': { body: completeStudio }, 'GET /': { body: [] } })
    const release = server.hold('GET /studio')
    render(
      <MemoryRouter>
        <ReceivablesPage />
      </MemoryRouter>,
    )
    const section = await screen.findByRole('region', { name: '該收的錢' })
    expect(within(section).getByRole('button', { name: '處理中…' })).toBeDisabled()
    expect(within(section).queryByRole('link', { name: '傳催款訊息：王宅 第 2 期' })).toBeNull()
    release()
    const nudge = await within(section).findByRole('link', { name: '傳催款訊息：王宅 第 2 期' })
    expect(new URL(nudge.getAttribute('href') ?? '').searchParams.get('text')).toContain(completeStudio.bankAccount)
  })

  it('writes the same deadline as the case page for a request without its own date', async () => {
    const future = { ...overview, receivables: [{ ...overview.receivables[0], requestedAt: '2027-02-04T02:00:00Z', daysOutstanding: -47, status: 'requested' as const, daysOverdue: 0, dueOn: '2027-02-11' }] }
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => respond(String(input).includes('/api/cases') ? [] : future)),
    )
    render(
      <MemoryRouter>
        <ReceivablesPage />
      </MemoryRouter>,
    )

    expect(await screen.findByText(/^期限 (2027\/)?2\/11/)).toBeInTheDocument()
    expect(screen.queryByText(/沒寫期限|-47/)).toBeNull()
  })

  it('shows totals, overdue receivables and an empty month', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => respond(String(input).includes('/api/cases') ? [] : overview)),
    )
    render(
      <MemoryRouter>
        <ReceivablesPage />
      </MemoryRouter>,
    )

    const collect = await screen.findByRole('region', { name: '該收的錢' })
    expect(within(collect).getByRole('link', { name: /王宅.*第 2 期.*NT\$ 400,000.*逾期 12 天/ })).toHaveAttribute('href', '/cases/1?tab=payments#payment-2')
    expect(screen.getByText('這個月還沒有記錄收款。')).toBeInTheDocument()
    expect(screen.getByRole('region', { name: '合約還沒請款' })).toHaveTextContent('1 案・NT$ 350,000')
    expect(within(screen.getByRole('region', { name: '合約還沒請款' })).getByRole('link', { name: /王宅/ })).toHaveAttribute('href', '/cases/1?tab=payments')
    const margin = within(screen.getByRole('region', { name: '各案毛利' })).getByRole('link', { name: /王宅.*預估毛利.*25%/ })
    expect(margin).toHaveAttribute('href', '/cases/1?tab=expenses#profit')
    const inOrder = ['該收的錢', '合約還沒請款', '本月已收', '每月收支', '各案毛利', '帳務工具'].map((name) => screen.getByRole('region', { name }))
    for (const [index, region] of inOrder.slice(1).entries()) {
      expect(inOrder[index].compareDocumentPosition(region) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    }
      fireEvent.click(screen.getByRole('link', { name: /還沒付師傅/ }))
    expect(screen.getByRole('link', { name: /王宅・水電.*12\/3/ })).toHaveAttribute('href', '/cases/1?tab=expenses')
    const statement = screen.getByRole('link', { name: '傳對帳明細給阿明' })
    expect(new URL(statement.getAttribute('href') ?? '').searchParams.get('text')).toContain('阿明師傅您好，目前還沒付給您的款項')
    localStorage.clear()
  })

  it('folds the tools that have no data yet, and lists every tool when that cannot be told', async () => {
    const tools = async (used: { status?: number; body: unknown }) => {
      heldServer({ 'GET /receivables': { body: overview }, 'GET /studio': { body: completeStudio }, 'GET /features-in-use': used, 'GET /': { body: [] } })
      const { unmount } = render(
        <MemoryRouter>
          <ReceivablesPage />
        </MemoryRouter>,
      )
      const nav = within(await screen.findByRole('navigation', { name: '帳務工具' }))
      await nav.findByRole('link', { name: '月報' })
      const folded = nav.queryByText(/^還沒用到的/)?.textContent
      const inPlace = nav.getByRole('link', { name: '現金流' }).closest('details') === null
      unmount()
      return { folded, inPlace }
    }
    expect(await tools({ body: { vendors: true, cashFlow: true, yearGoal: false, yearSummary: false, studioCosts: false, payees: false, todoTemplates: false } })).toEqual({ folded: '還沒用到的 4 項', inPlace: true })
    expect(await tools({ status: 500, body: { error: 'server_error', message: '系統忙碌中' } })).toEqual({ folded: undefined, inPlace: true })
  })

  it('leads from the crew side to paying everyone in one go, or back to the round left half way', async () => {
    const open = async (body: ReceivablesOverview) => {
      vi.stubGlobal('fetch', vi.fn(() => respond(body)))
      const { unmount } = render(
        <MemoryRouter initialEntries={['/money#payables']}>
          <ReceivablesPage />
        </MemoryRouter>,
      )
      const entry = await within(await screen.findByRole('region', { name: '該付的錢' })).findByRole('link', { name: /這次要付誰|接著付/ })
      expect(entry).toHaveAttribute('href', '/money/pay')
      const words = entry.textContent
      unmount()
      return words
    }
    expect(await open(overview)).toBe('這次要付誰，一次轉完')
    expect(await open({ ...overview, payoutsLeft: 2 })).toBe('接著付，還有 2 位沒轉')
    localStorage.clear()
  })

  it('shows this month first and any of the last six months on tap', async () => {
    vi.stubGlobal('fetch', vi.fn(() => respond(overview)))
    render(
      <MemoryRouter>
        <ReceivablesPage />
      </MemoryRouter>,
    )
    const result = await screen.findByRole('region', { name: '每月收支' })
    expect(within(result).getByText('12 月已收').parentElement).toHaveTextContent('NT$ 150,000')
    expect(within(result).getByText(/收到減付出/)).toHaveTextContent('12 月收到減付出 NT$ 21,000')
    expect(within(result).getAllByRole('button')).toHaveLength(6)
    fireEvent.click(within(result).getByRole('button', { name: '9 月：已收 NT$ 0，支出 NT$ 45,000' }))
    expect(within(result).getByText('9 月支出').parentElement).toHaveTextContent('NT$ 45,000')
    expect(within(result).getByText(/收到減付出/)).toHaveTextContent('9 月收到減付出 -NT$ 45,000')
    expect(within(result).getByRole('link', { name: '9 月月報' })).toHaveAttribute('href', '/money/report?month=2026-09')
  })

  it('says so when there is nothing to collect or pay today', async () => {
    vi.stubGlobal('fetch', vi.fn(() => respond({ ...overview, receivables: [], payables: [] })))
    render(
      <MemoryRouter>
        <ReceivablesPage />
      </MemoryRouter>,
    )
    expect(await screen.findByText('沒有請了款還沒收到的錢。')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('link', { name: /還沒付師傅/ }))
    expect(await screen.findByText('沒有還沒付師傅的錢。')).toBeVisible()
    localStorage.clear()
  })

  it('shows a crew claim waiting for review next to what is owed to crews', async () => {
    const claim = { id: 5, caseId: 1, caseName: '王宅', crewAssignmentId: 3, trade: '水電', payee: '阿明', amount: 91000, person: 'p', personName: '阿明' }
    vi.stubGlobal('fetch', vi.fn(() => respond({ ...overview, payables: [], pendingClaims: [claim] })))
    render(
      <MemoryRouter>
        <ReceivablesPage />
      </MemoryRouter>,
    )
    const pay = await screen.findByRole('link', { name: /還沒付師傅/ })
    expect(pay).toHaveTextContent('還沒付師傅 NT$ 0待核對 NT$ 91,000')
    fireEvent.click(pay)
    expect(await screen.findByRole('link', { name: /阿明.*NT\$\s91,000去核對/ })).toHaveAttribute('href', '/cases/1?tab=expenses#crew-claims')
    expect(screen.queryByText('沒有還沒付師傅的錢。')).toBeNull()
    localStorage.clear()
  })

  it('shows the actual margin after acceptance and says what the expected margin still misses', async () => {
    const margins: ReceivablesOverview = {
      ...overview,
      margins: [
        { caseId: 1, caseName: '王宅', contractTotal: 1000000, expenseTotal: 750000, estimatedCost: 700000, expectedCost: 750000, unknownTrades: 0, completed: true, missingCostItems: 2 },
        { caseId: 2, caseName: '林宅', contractTotal: 300000, expenseTotal: 0, estimatedCost: 0, expectedCost: 0, unknownTrades: 2, atMost: true, completed: false },
        { caseId: 3, caseName: '張宅', contractTotal: 315000, contractTax: 15000, expenseTotal: 60000, estimatedCost: 90000, expectedCost: 120000, unknownTrades: 1, atMost: true, materialTrades: ['水電'], completed: false },
      ],
    }
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => respond(String(input).includes('/api/cases') ? [] : margins)),
    )
    render(
      <MemoryRouter>
        <ReceivablesPage />
      </MemoryRouter>,
    )

    const accepted = await screen.findByRole('link', { name: /王宅.*實際毛利・報價最多 30%.*25%/ })
    expect(accepted).toHaveAttribute('href', '/cases/1/lookback')
    const uncosted = screen.getByRole('link', { name: /林宅/ })
    expect(uncosted).toHaveAttribute('href', '/cases/2?tab=expenses#profit')
    expect(within(uncosted).getByText('還算不出來')).toBeInTheDocument()
    const partly = screen.getByRole('link', { name: /張宅.*預估毛利・少算 1 個工種.*最多 60%/ })
    expect(partly).toHaveTextContent('NT$ 180,000')
  })

  it('lists retention that can be requested now', async () => {
    const withRetention: ReceivablesOverview = {
      ...overview,
      retentionDue: [{ milestoneId: 6, caseId: 3, caseName: '林宅', name: '保固金', amount: 50000, retentionMonths: 12, dueOn: '2027-12-01' }],
    }
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => respond(String(input).includes('/api/cases') ? [] : withRetention)),
    )
    render(
      <MemoryRouter>
        <ReceivablesPage />
      </MemoryRouter>,
    )
    const section = await screen.findByRole('region', { name: '該收的錢' })
    expect(within(section).getByRole('link', { name: /林宅.*可以請款・保固金.*NT\$ 50,000/ })).toHaveAttribute('href', '/cases/3?tab=payments#billing-due')
  })

  it('lists milestones whose billing condition is met, each going to what is due in its case', async () => {
    const withReady: ReceivablesOverview = {
      ...overview,
      billingReady: [
        { milestoneId: 11, caseId: 3, caseName: '林宅', clientName: '', name: '第 2 期', amount: 300000, metOn: '2026-12-10', triggerKind: 'trade_done', trade: '木作' },
        { milestoneId: 12, caseId: 4, caseName: '陳宅', clientName: '', name: '尾款', amount: 120000, metOn: '2026-12-11', triggerKind: 'accepted' },
        { milestoneId: 13, caseId: 5, caseName: '王宅', clientName: '', name: '木作進場', amount: 80000, metOn: '2026-12-12', triggerKind: 'trade_start', trade: '木作' },
      ],
    }
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => respond(String(input).includes('/api/cases') ? [] : withReady)),
    )
    render(
      <MemoryRouter>
        <ReceivablesPage />
      </MemoryRouter>,
    )
    const section = await screen.findByRole('region', { name: '該收的錢' })
    expect(within(section).getByRole('link', { name: /林宅.*可以請款・第 2 期.*NT\$ 300,000/ })).toHaveAttribute('href', '/cases/3?tab=payments#billing-due')
    expect(within(section).getByRole('link', { name: /陳宅.*可以請款・尾款/ })).toHaveAttribute('href', '/cases/4?tab=payments#billing-due')
    expect(within(section).getByRole('link', { name: /王宅.*可以請款・木作進場/ })).toHaveAttribute('href', '/cases/5?tab=payments#billing-due')
  })

  it('requests two ready installments of one case together and sends one LINE message', async () => {
    const withReady: ReceivablesOverview = {
      ...overview,
      billingReady: [
        { milestoneId: 11, caseId: 3, caseName: '林宅', clientName: '林小姐', name: '第 2 期', amount: 300000, metOn: '2026-12-10', triggerKind: 'trade_done', trade: '木作' },
        { milestoneId: 12, caseId: 4, caseName: '陳宅', clientName: '', name: '尾款', amount: 120000, metOn: '2026-12-11', triggerKind: 'accepted' },
        { milestoneId: 13, caseId: 3, caseName: '林宅', clientName: '林小姐', name: '第 3 期', amount: 200000, metOn: '2026-12-12', triggerKind: 'accepted' },
      ],
    }
    const requests: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (init?.method === 'POST') {
          requests.push(url)
          const id = Number(url.split('/payments/')[1]?.split('/')[0])
          const ready = withReady.billingReady!.find((r) => r.milestoneId === id)!
          return respond({ id, name: ready.name, amount: ready.amount, paidAmount: 0, status: 'requested', dueOn: null, requestedAt: '2026-12-19T00:00:00Z', shareToken: `tok${id}` })
        }
        if (url.endsWith('/api/studio')) {
          return respond(completeStudio)
        }
        return respond(url.includes('/api/cases') ? [] : withReady)
      }),
    )
    render(
      <MemoryRouter>
        <ReceivablesPage />
      </MemoryRouter>,
    )
    const section = await screen.findByRole('region', { name: '該收的錢' })
    expect(within(section).queryByRole('button', { name: /陳宅一起請款/ })).toBeNull()
    fireEvent.click(within(section).getByRole('button', { name: /^林宅一起請款（2 期）NT\$ [\d,]+$/ }))
    fireEvent.click(await within(section).findByRole('button', { name: '確定請款 2 期' }))
    expect(await within(section).findByText('已請款 2 期，共 NT$ 500,000，傳一則給業主')).toBeInTheDocument()
    expect(requests).toEqual(['/api/payments/11/request', '/api/payments/13/request'])
    expect(within(section).getByText('已請款')).toBeInTheDocument()
    const text = new URL(within(section).getByRole('link', { name: '傳到 LINE：2 期請款' }).getAttribute('href') ?? '').searchParams.get('text') ?? ''
    expect(text).toContain('林小姐您好，「林宅」以下 2 期一起請款，共 NT$ 500,000：')
  })

  it('reminds what can be billed before a stop notice starting within 30 days', async () => {
    const today = todayInTaipei()
    const notice = (id: number, startsIn: number): StopNotice => ({
      id,
      title: id === 1 ? '春節停工公告' : '清明停工',
      startsOn: addDays(today, startsIn),
      endsOn: addDays(today, startsIn + 9),
      message: '',
      cases: [{ caseId: 3, name: '林宅', clientName: '', clientSentAt: null, crews: [] }],
      billing: [
        { milestoneId: 31, caseId: 3, name: '開工款', ordinal: 1, amount: 300000, readyNow: true, readyOn: today, triggerKind: 'quote_confirmed' },
        { milestoneId: 32, caseId: 3, name: '木作進場', ordinal: 2, amount: 250000, readyNow: false, readyOn: addDays(today, 5), triggerKind: 'trade_start', trade: '木作' },
      ],
      createdAt: '2026-12-01T00:00:00Z',
      updatedAt: '2026-12-01T00:00:00Z',
    })
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input)
        if (url.endsWith('/api/stop-notices')) {
          return respond([notice(1, 20), notice(2, 40)])
        }
        return respond(url.includes('/api/cases') ? [] : overview)
      }),
    )
    render(
      <MemoryRouter>
        <ReceivablesPage />
      </MemoryRouter>,
    )
    const section = await screen.findByRole('region', { name: '該收的錢' })
    const rows = await within(section).findAllByRole('link', { name: /停工前可以請的款/ })
    expect(rows).toHaveLength(1)
    expect(rows[0]).toHaveTextContent('春節停工公告')
    expect(rows[0]).toHaveTextContent('20 天後開始')
    expect(rows[0]).toHaveTextContent('現在就可以請 NT$ 300,000')
    expect(rows[0]).toHaveTextContent('NT$ 550,000')
    expect(rows[0]).toHaveAttribute('href', '/studio/stop-notices')
  })

  it('reminds about advances not yet billed and lists billed ones with what is waiting', async () => {
    const withAdvances: ReceivablesOverview = {
      ...overview,
      receivables: [{ ...overview.receivables[0], milestoneId: 8, name: '代墊款（冰箱）', amount: 32000, kind: 'advance', status: 'requested', daysOverdue: 0 }],
      unbilledAdvances: [{ caseId: 3, caseName: '林宅', count: 2, amount: 38000 }],
    }
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => respond(String(input).includes('/api/cases') ? [] : withAdvances)),
    )
    render(
      <MemoryRouter>
        <ReceivablesPage />
      </MemoryRouter>,
    )
    const section = await screen.findByRole('region', { name: '該收的錢' })
    expect(within(section).getByRole('link', { name: /林宅.*代墊款還沒請・2 筆/ })).toHaveAttribute('href', '/cases/3?tab=payments')
    expect(within(section).getByRole('link', { name: /^王宅代墊款（冰箱）/ })).toBeInTheDocument()
  })

  it('lists deposits waiting to be refunded with their total', async () => {
    const withDeposits: ReceivablesOverview = {
      ...overview,
      depositsOutstanding: 40000,
      deposits: [
        { depositId: 1, caseId: 3, caseName: '林宅', payee: '房東', amount: 10000, paidOn: '2026-11-01', expectedRefundOn: '2026-11-25', overdue: true },
        { depositId: 2, caseId: 3, caseName: '林宅', payee: '管委會', amount: 30000, paidOn: '2026-12-01', expectedRefundOn: '', overdue: false },
      ],
    }
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => respond(String(input).includes('/api/cases') ? [] : withDeposits)),
    )
    render(
      <MemoryRouter>
        <ReceivablesPage />
      </MemoryRouter>,
    )
    const section = await screen.findByRole('region', { name: '押金待退' })
    expect(section).toHaveTextContent('2 筆・NT$ 40,000')
    expect(section.querySelector('details')).toHaveAttribute('open')
    expect(within(section).getByRole('link', { name: /林宅・房東.*到期未退/ })).toHaveAttribute('href', '/cases/3?tab=deposits')
    expect(within(section).getByText(/未填預計退還日/)).toBeInTheDocument()
  })

  it('lists overpayments owed to clients, archived cases included, and scrolls there from the home reminder', async () => {
    const open = { total: 10000, items: [{ caseId: 3, caseName: '林宅', amount: 4000 }, { caseId: 4, caseName: '陳宅', amount: 6000, archived: true }] }
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input)
        return respond(url.includes('/api/overpayments') ? open : url.includes('/api/cases') ? [] : overview)
      }),
    )
    const scroll = vi.fn()
    Element.prototype.scrollIntoView = scroll
    render(
      <MemoryRouter initialEntries={['/money#overpayments']}>
        <ReceivablesPage />
      </MemoryRouter>,
    )
    const section = await screen.findByRole('region', { name: '溢收待退' })
    expect(within(section).getByRole('heading')).toHaveTextContent('NT$ 10,000')
    expect(within(section).getByRole('link', { name: '林宅到結算單記錄退款NT$ 4,000' })).toHaveAttribute('href', '/cases/3/settlement#client-refunds')
    expect(within(section).getByRole('link', { name: '陳宅已封存・到結算單記錄退款NT$ 6,000' })).toHaveAttribute('href', '/cases/4/settlement#client-refunds')
    await waitFor(() => expect(scroll).toHaveBeenCalled())
  })

  it('shows the shortfall of a part-paid milestone', async () => {
    const withPartial: ReceivablesOverview = {
      ...overview,
      receivables: [{ ...overview.receivables[0], amount: 4920, paidAmount: 30000, status: 'partial', daysOverdue: 0 }],
    }
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => respond(String(input).includes('/api/cases') ? [] : withPartial)),
    )
    render(
      <MemoryRouter>
        <ReceivablesPage />
      </MemoryRouter>,
    )
    const section = await screen.findByRole('region', { name: '該收的錢' })
    expect(within(section).getByRole('link', { name: /王宅.*NT\$ 4,920/ })).toBeInTheDocument()
    expect(within(section).getByText(/^已收 NT\$ 30,000/)).toBeInTheDocument()
  })

  it('splits this month collections by payment method', async () => {
    const withCollections: ReceivablesOverview = {
      ...overview,
      collections: [
        { paymentId: 1, milestoneId: 3, caseId: 1, caseName: '王宅', name: '第 1 期', paidAmount: 100000, paidAt: '2026-12-05T02:00:00Z', method: 'transfer' },
        { paymentId: 2, milestoneId: 4, caseId: 1, caseName: '王宅', name: '追加', paidAmount: 50000, paidAt: '2026-12-06T02:00:00Z', method: '' },
      ],
      collectedByMethod: [
        { method: 'transfer', amount: 100000, count: 1 },
        { method: '', amount: 50000, count: 1 },
      ],
    }
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => respond(String(input).includes('/api/cases') ? [] : withCollections)),
    )
    render(
      <MemoryRouter>
        <ReceivablesPage />
      </MemoryRouter>,
    )
    const totals = await screen.findByRole('list', { name: '依付款方式' })
    const items = within(totals).getAllByRole('listitem')
    expect(items.map((item) => item.textContent)).toEqual(['匯款 1 筆NT$ 100,000', '未記錄 1 筆NT$ 50,000'])
  })

  it('keeps one row per payment when one installment was paid in parts', async () => {
    const paid = (paymentId: number, milestoneId: number, name: string, paidAmount: number) => ({ paymentId, milestoneId, caseId: 1, caseName: '王宅', name, paidAmount, paidAt: '2026-12-05T00:00:00Z', method: 'transfer' as const })
    const parts = [paid(12, 2, '第 2 期', 222), paid(11, 2, '第 2 期', 111)]
    const complaints = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => respond(String(input).includes('/receivables') ? { ...overview, collections: parts } : [])))
    render(
      <MemoryRouter>
        <ReceivablesPage />
      </MemoryRouter>,
    )
    const section = await screen.findByRole('region', { name: '本月已收' })
    expect(within(section).getAllByRole('link', { name: /第 2 期/ })).toHaveLength(2)
    expect(complaints).not.toHaveBeenCalled()
    complaints.mockRestore()
  })

  it('lists client refunds in this month collections linking to the settlement', async () => {
    const withRefund: ReceivablesOverview = {
      ...overview,
      collections: [{ milestoneId: 0, refundId: 7, caseId: 1, caseName: '王宅', name: '退還溢收', paidAmount: -6000, paidAt: '2026-12-05T16:00:00Z', method: 'cash' }],
    }
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => respond(String(input).includes('/api/cases') ? [] : withRefund)),
    )
    render(
      <MemoryRouter>
        <ReceivablesPage />
      </MemoryRouter>,
    )
    const link = await screen.findByRole('link', { name: /王宅・退還溢收/ })
    expect(link).toHaveAttribute('href', '/cases/1/settlement')
    expect(link).toHaveTextContent('退給業主')
    expect(screen.getByText(/已扣退給業主的款項/)).toBeInTheDocument()
  })

  it('downloads the ledger of the picked month', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => respond(String(input).includes('/api/cases') ? [] : overview)),
    )
    render(
      <MemoryRouter>
        <ReceivablesPage />
      </MemoryRouter>,
    )
    const download = await screen.findByRole('link', { name: '下載收支 CSV' })
    expect(download).toHaveAttribute('href', '/api/ledger.csv?month=2026-12')
    fireEvent.change(screen.getByLabelText('月份'), { target: { value: '2026-11' } })
    expect(download).toHaveAttribute('href', '/api/ledger.csv?month=2026-11')
    expect(screen.getByRole('link', { name: '看月報（可列印／存 PDF）' })).toHaveAttribute('href', '/money/report?month=2026-11')
    expect(await screen.findByRole('link', { name: '現金流' })).toHaveAttribute('href', '/money/cash-flow')
    expect(screen.getByRole('link', { name: '對帳' })).toHaveAttribute('href', '/money/reconcile')
  })

  it('marks everything owed to one payee as paid after confirming', async () => {
    let paidIds: unknown = null
    let paidBody: unknown = null
    let current = overview
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        if (String(input).endsWith('/expenses/paid')) {
          paidBody = JSON.parse(String(init?.body))
          paidIds = (paidBody as { ids: number[] }).ids
          current = { ...overview, payables: [], recentlyPaid: [{ ...overview.payables[0], paidOn: '2026-12-11' }] }
          return Promise.resolve(new Response(JSON.stringify({ updated: 1 }), { headers: { 'Content-Type': 'application/json' } }))
        }
        return respond(String(input).includes('/api/cases') ? [] : current)
      }),
    )
    render(
      <MemoryRouter initialEntries={['/money#pay']}>
        <ReceivablesPage />
      </MemoryRouter>,
    )
    fireEvent.click(await screen.findByRole('button', { name: '標記已付' }))
    expect(screen.getByText(/確定已付給阿明/)).toBeInTheDocument()
    const paidOn = screen.getByLabelText(/付款日/) as HTMLInputElement
    expect(paidOn.value).toBe(todayInTaipei())
    fireEvent.change(paidOn, { target: { value: '2999-01-01' } })
    expect(screen.getByRole('button', { name: '確定已付' })).toBeDisabled()
    fireEvent.change(paidOn, { target: { value: '2026-12-10' } })
    fireEvent.click(screen.getByRole('button', { name: '確定已付' }))
    await waitFor(() => expect(screen.queryByRole('region', { name: '該付的錢' })).toBeNull())
    expect(paidIds).toEqual([9])
    expect(paidBody).toEqual({ ids: [9], paidOn: '2026-12-10' })
    const notice = screen.getByRole('region', { name: '付款通知' })
    const line = decodeURIComponent(within(notice).getByRole('link', { name: '傳到 LINE' }).getAttribute('href') ?? '')
    expect(line).toMatch(/^https:\/\/line\.me\/R\/share\?text=阿明師傅您好，以下款項已於 12\/10 匯出，共 NT\$ 30,000：\n・王宅 水電 NT\$ 30,000（12\/3）\n請查收，謝謝！$/)
    expect(line).not.toContain('/s/')
    fireEvent.click(within(notice).getByRole('button', { name: '先不用' }))
    expect(screen.queryByRole('region', { name: '付款通知' })).toBeNull()
    const recent = screen.getByRole('region', { name: '最近已付' })
    expect(recent.querySelector('details')).not.toHaveAttribute('open')
    fireEvent.click(within(recent).getByRole('heading', { name: '最近已付' }))
    fireEvent.click(within(recent).getByRole('button', { name: '傳付款通知' }))
    expect(decodeURIComponent(within(recent).getByRole('link', { name: '傳到 LINE' }).getAttribute('href') ?? '')).toContain('以下款項已於 12/11 匯出')
  })

  it('stays at the top when the money page was opened without the payables link', async () => {
    const scrolled = vi.fn()
    const originalScroll = Element.prototype.scrollIntoView
    Element.prototype.scrollIntoView = scrolled
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => respond(String(input).includes('/api/cases') ? [] : overview)),
    )
    try {
      render(
        <MemoryRouter initialEntries={['/money']}>
          <ReceivablesPage />
        </MemoryRouter>,
      )
      await screen.findByRole('region', { name: '該收的錢' })
      await settleEffects()
      expect(scrolled).not.toHaveBeenCalled()
    } finally {
      Element.prototype.scrollIntoView = originalScroll
    }
  })

  it('lists each payable once, the payee past the pay date first, opened when home sent her there', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-15T04:00:00Z') })
    const scrolled = vi.fn()
    const originalScroll = Element.prototype.scrollIntoView
    Element.prototype.scrollIntoView = scrolled
    const payable = overview.payables[0]
    let current: ReceivablesOverview = {
      ...overview,
      payables: [
        { ...payable, expectedPayOn: '2026-12-16', dueOn: '2026-12-16' },
        { ...payable, expenseId: 10, caseName: '林宅', amount: 8000, expectedPayOn: '2026-12-15', dueOn: '2026-12-15' },
        { ...payable, expenseId: 11, payee: '阿華', trade: '木作', amount: 5000, expectedPayOn: '2026-12-10', dueOn: '2026-12-10' },
        { ...payable, expenseId: 12, payee: '老李', trade: '木作', amount: 600, expectedPayOn: '', claimRecordedOn: '2026-12-05', dueOn: '2026-12-12' },
        { ...payable, expenseId: 13, payee: '老李', trade: '木作', amount: 100, expectedPayOn: '', claimRecordedOn: '2026-12-09', dueOn: '2026-12-16' },
      ],
    }
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        if (String(input).endsWith('/expenses/paid')) {
          current = { ...current, payables: current.payables.filter((p) => p.payee !== '阿明') }
          return respond({ updated: 2 })
        }
        return respond(String(input).includes('/api/cases') ? [] : current)
      }),
    )
    try {
      render(
        <MemoryRouter initialEntries={['/money#payables']}>
          <ReceivablesPage />
        </MemoryRouter>,
      )
      const payables = await screen.findByRole('region', { name: '該付的錢' })
      await waitFor(() => expect(scrolled).toHaveBeenCalled())
      expect(within(payables).getByText('3 筆到付款日了，共 NT$ 13,600')).toBeInTheDocument()
      const folds = () => within(payables).getAllByRole('group')
      expect(folds().map((fold) => fold.querySelector('strong')?.textContent)).toEqual(['阿華', '老李', '阿明'])
      expect(folds().every((fold) => fold.hasAttribute('open'))).toBe(true)
      expect(folds()[0]).toHaveTextContent('預計 12/10、已過 5 天')
      expect(folds()[1]).toHaveTextContent('師傅請款記帳已 10 天、還沒付')
      expect(folds()[2]).toHaveTextContent('預計 12/15、就是今天')
      expect(within(payables).getAllByRole('link', { name: /林宅/ })).toHaveLength(1)
      expect(screen.queryByText('該付款了')).not.toBeInTheDocument()
      fireEvent.click(within(folds()[2]).getByRole('button', { name: '全部標記已付' }))
      expect(folds()[2]).toHaveTextContent('確定已付給阿明共 NT$ 38,000（2 筆）？')
      fireEvent.click(within(folds()[2]).getByRole('button', { name: '確定已付' }))
      await waitFor(() => expect(folds()).toHaveLength(2))
    } finally {
      vi.useRealTimers()
      Element.prototype.scrollIntoView = originalScroll
    }
  })

  it('marks one of two people of the same name as paid, and warns when only the name says it is one person', async () => {
    const chen = { ...overview.payables[0], payee: '陳師傅', caseName: '林宅', trade: '水電', amount: 12000, person: { key: 'name:陳師傅@0911', name: '陳師傅', namesakes: true } }
    const other = { ...chen, expenseId: 21, caseName: '王宅', amount: 9000, person: { ...chen.person, key: 'name:陳師傅@0922' } }
    const hua = { ...chen, expenseId: 22, payee: '阿華', amount: 300, person: { key: 'name:阿華', name: '阿華', nameOnly: true } }
    const bodies: unknown[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        if (String(input).endsWith('/expenses/paid')) {
          bodies.push(JSON.parse(String(init?.body)))
          return respond({ updated: 1 })
        }
        return respond(String(input).includes('/api/cases') ? [] : { ...overview, payables: [chen, other, hua, { ...hua, expenseId: 23, caseName: '王宅' }] })
      }),
    )
    render(
      <MemoryRouter initialEntries={['/money#payables']}>
        <ReceivablesPage />
      </MemoryRouter>,
    )
    const payables = await screen.findByRole('region', { name: '該付的錢' })
    const folds = within(payables).getAllByRole('group').filter((fold) => fold.classList.contains('payables__payee'))
    expect(folds).toHaveLength(3)
    expect(folds[1]).toHaveTextContent('不只一位叫陳師傅，這是王宅・水電的那位')
    expect(within(folds[1]).queryByRole('button', { name: '加入通訊錄' })).toBeNull()
    fireEvent.click(within(folds[2]).getByRole('button', { name: '全部標記已付' }))
    expect(folds[2]).toHaveTextContent('阿華不在通訊錄，這 2 筆只看名字算成同一位。')
    fireEvent.click(within(folds[1]).getByRole('button', { name: '標記已付' }))
    fireEvent.click(within(folds[1]).getByRole('button', { name: '確定已付' }))
    await waitFor(() => expect(bodies).toEqual([expect.objectContaining({ ids: [21] })]))
  })

  it('says which part of a total is not due yet and reminds of withholding before a big payment is marked', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-15T04:00:00Z') })
    const payable = { ...overview.payables[0], amount: 15000, mayWithhold: true, dueOn: '2026-12-15' }
    const later = { ...payable, expenseId: 12, dueOn: '2026-12-16' }
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => respond(String(input).includes('/api/cases') ? [] : { ...overview, payables: [payable, later] })),
    )
    try {
      render(
        <MemoryRouter initialEntries={['/money#payables']}>
          <ReceivablesPage />
        </MemoryRouter>,
      )
      const payables = await screen.findByRole('region', { name: '該付的錢' })
      expect(screen.getByRole('link', { name: /還沒付師傅/ })).toHaveTextContent('還沒付師傅 該付了NT$ 15,000總共 NT$ 30,000')
      expect(payables).toHaveTextContent('1 筆到付款日了，NT$ 15,000另 1 筆還沒到付款日')
      fireEvent.click(within(payables).getByRole('button', { name: '全部標記已付' }))
      expect(payables).toHaveTextContent('其中 NT$ 15,000（1 筆）還沒到付款日。')
      expect(within(payables).getByText(/付款前先問記帳士/)).toBeInTheDocument()
      fireEvent.click(within(payables).getByRole('button', { name: '取消' }))
      fireEvent.click(within(payables).getAllByRole('button', { name: /只標這筆已付/ })[0])
      expect(within(payables).queryByText(/付款前先問記帳士/)).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it('lists every payee past the pay date open on a laptop, with one green LINE button', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-15T04:00:00Z') })
    stubScreenWidth(1280)
    const payable = { ...overview.payables[0], expectedPayOn: '2026-12-10', dueOn: '2026-12-10' }
    const later = { ...payable, expenseId: 12, payee: '老李', expectedPayOn: '2026-12-30', dueOn: '2026-12-30' }
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => respond(String(input).includes('/api/cases') ? [] : { ...overview, payables: [payable, { ...payable, expenseId: 11, payee: '阿華' }, later] })),
    )
    try {
      render(
        <MemoryRouter initialEntries={['/money#pay']}>
          <ReceivablesPage />
        </MemoryRouter>,
      )
      const payables = await screen.findByRole('region', { name: '該付的錢' })
      const folds = within(payables).getAllByRole('group')
      expect(folds.map((fold) => [fold.querySelector('strong')?.textContent, fold.hasAttribute('open')])).toEqual([['阿明', true], ['阿華', true]])
      expect(within(payables).queryByRole('link', { name: /傳對帳明細給老李/ })).toBeNull()
      expect(payables.querySelectorAll('.button--line')).toHaveLength(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('marks a single due payable paid from its row', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-15T04:00:00Z') })
    const payable = overview.payables[0]
    let current: ReceivablesOverview = {
      ...overview,
      payables: [
        { ...payable, expectedPayOn: '2026-12-10', dueOn: '2026-12-10' },
        { ...payable, expenseId: 10, caseName: '林宅', amount: 8000, expectedPayOn: '2026-12-15', dueOn: '2026-12-15' },
      ],
    }
    let paidBody: unknown = null
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        if (String(input).endsWith('/expenses/paid')) {
          paidBody = JSON.parse(String(init?.body))
          current = { ...current, payables: current.payables.filter((p) => p.expenseId !== 10) }
          return respond({ updated: 1 })
        }
        return respond(String(input).includes('/api/cases') ? [] : current)
      }),
    )
    try {
      render(
        <MemoryRouter initialEntries={['/money#pay']}>
          <ReceivablesPage />
        </MemoryRouter>,
      )
      const payables = await screen.findByRole('region', { name: '該付的錢' })
      expect(within(payables).getByRole('group')).not.toHaveAttribute('open')
      fireEvent.click(within(payables).getByRole('button', { name: '只標這筆已付：林宅 NT$ 8,000' }))
      expect(within(payables).getByText(/確定已付給阿明/)).toBeInTheDocument()
      const paidOn = within(payables).getByLabelText(/付款日/) as HTMLInputElement
      expect(paidOn.value).toBe('2026-12-15')
      expect(paidOn.max).toBe('2026-12-15')
      fireEvent.change(paidOn, { target: { value: '2026-12-16' } })
      expect(within(payables).getByRole('button', { name: '確定已付' })).toBeDisabled()
      fireEvent.change(paidOn, { target: { value: '2026-12-14' } })
      fireEvent.click(within(payables).getByRole('button', { name: '確定已付' }))
      await waitFor(() => expect(within(payables).queryByText(/林宅/)).toBeNull())
      expect(within(payables).getByRole('button', { name: '標記已付' })).toBeInTheDocument()
      expect(paidBody).toEqual({ ids: [10], paidOn: '2026-12-14' })
      expect(screen.getByRole('region', { name: '付款通知' })).toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('links payees to the crew directory, by name or alias, and offers to add the others', async () => {
    const posted: unknown[] = []
    const withPayees: ReceivablesOverview = {
      ...overview,
      payables: [
        { expenseId: 9, caseId: 1, caseName: '王宅', payee: '水電阿明', trade: '水電', amount: 30000, spentOn: '2026-12-03', paidOn: '', note: '' },
        { expenseId: 10, caseId: 1, caseName: '王宅', payee: '小林', trade: '木作', amount: 8000, spentOn: '2026-12-04', paidOn: '', note: '' },
      ],
    }
    const contacts: CrewContact[] = [{ id: 7, name: '阿明', trades: ['水電'], phone: '', lineId: '', note: '', aliases: ['水電阿明'], lastWorkedOn: '', caseCount: 0 }]
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (url.includes('/api/crew-contacts') && init?.method === 'POST') {
          posted.push(JSON.parse(String(init.body)))
          return respond({ ...contacts[0], id: 8, name: '小林', aliases: [] })
        }
        if (url.includes('/api/crew-contacts')) {
          return respond(contacts)
        }
        return respond(url.includes('/api/cases') ? [] : withPayees)
      }),
    )
    render(
      <MemoryRouter initialEntries={['/money#pay']}>
        <Routes>
          <Route path="/money" element={<ReceivablesPage />} />
          <Route path="/crews/:crewId" element={<CurrentLocation />} />
        </Routes>
      </MemoryRouter>,
    )
    expect(await screen.findByRole('link', { name: '水電阿明（阿明）：看通訊錄' })).toHaveAttribute('href', '/crews/7')
    expect(await screen.findByRole('link', { name: '師傅通訊錄' })).toHaveAttribute('href', '/crews')
    fireEvent.click(screen.getByRole('button', { name: '加入通訊錄' }))
    expect(await screen.findByTestId('location')).toHaveTextContent('/crews/8')
    expect(posted).toEqual([{ name: '小林', trades: ['木作'], phone: '', lineId: '', note: '', aliases: [] }])
  })

  it('lists overdue payments with a nudge that records the reminder, but not for reported transfers', async () => {
    const withOverdue: ReceivablesOverview = {
      ...overview,
      receivables: [
        {
          milestoneId: 2,
          caseId: 1,
          caseName: '王宅',
          clientName: '王太太',
          name: '工程款（第 2 期）',
          amount: 100000,
          paidAmount: 300000,
          requestedAt: '2026-12-01T02:00:00Z',
          daysOutstanding: 19,
          status: 'overdue',
          dueOn: '2026-12-08',
          daysOverdue: 12,
          remindCount: 1,
          lastRemindedAt: '2026-12-10T01:05:00Z',
          shareToken: 'pay2',
        },
        {
          milestoneId: 5,
          caseId: 4,
          caseName: '陳宅',
          name: '設計費',
          amount: 50000,
          requestedAt: '2026-12-02T02:00:00Z',
          daysOutstanding: 18,
          status: 'overdue',
          dueOn: '2026-12-09',
          daysOverdue: 11,
          transferReported: true,
          reportedAmount: 30000,
          shareToken: 'pay5',
        },
        { milestoneId: 6, caseId: 4, caseName: '陳宅', name: '第 1 期', amount: 80000, requestedAt: '2026-12-12T02:00:00Z', daysOutstanding: 1, status: 'requested', dueOn: '2026-12-19', daysOverdue: 0 },
      ],
    }
    const reminded: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (url.includes('/reminded') && init?.method === 'POST') {
          reminded.push(url)
          return respond({})
        }
        if (url.includes('/api/studio')) {
          return respond({ name: '木與光', phone: '', lineId: '', taxId: '', address: '', bankName: '台灣銀行', bankAccount: '123456789', accountName: '', targetMarginPercent: 0 })
        }
        return respond(url.includes('/api/cases') ? [] : withOverdue)
      }),
    )
    render(
      <MemoryRouter>
        <ReceivablesPage />
      </MemoryRouter>,
    )
    const section = await screen.findByRole('region', { name: '該收的錢' })
    const rows = within(section).getAllByRole('listitem')
    expect(rows).toHaveLength(3)
    expect(within(rows[0]).getByRole('link', { name: /王宅.*工程款（第 2 期）.*NT\$ 100,000.*逾期 12 天/ })).toBeInTheDocument()
    expect(within(rows[0]).getByText(/^已收 NT\$ 300,000・期限 12\/8・業主還沒打開連結・(2026\/)?12\/10 催過$/)).toBeInTheDocument()
    expect(within(rows[1]).getByRole('link', { name: '核對匯款：陳宅 設計費' })).toHaveAttribute('href', '/cases/4?tab=payments#payment-5')
    expect(rows[1]).toHaveTextContent('NT$ 50,000逾期 11 天')
    expect(rows[1]).toHaveTextContent('業主說已匯 NT$ 30,000')
    expect(within(rows[1]).queryByRole('link', { name: /催款/ })).toBeNull()
    expect(within(rows[1]).queryByRole('button')).toBeNull()
    expect(within(rows[2]).getByRole('link', { name: /^陳宅第 1 期/ })).toHaveAttribute('href', '/cases/4?tab=payments#payment-6')
    const nudge = await within(rows[0]).findByRole('link', { name: '再傳催款訊息：王宅 工程款（第 2 期）' })
    await waitFor(() => expect(new URL(nudge.getAttribute('href') ?? '').searchParams.get('text')).toContain('匯款帳號：台灣銀行 123456789'))
    const text = new URL(nudge.getAttribute('href') ?? '').searchParams.get('text') ?? ''
    expect(text).toContain('王太太您好，再跟您確認一下「王宅」工程款（第 2 期）（已收 NT$ 300,000）尚待付款 NT$ 100,000')
    expect(text).toContain('/s/pay2')
    fireEvent.click(nudge)
    await waitFor(() => expect(reminded).toEqual(['/api/payments/2/reminded']))
  })
})

describe('ReceivablesPage uninvoiced payments', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    forgetIssuesInvoices()
  })

  const studio = { name: '', phone: '', lineId: '', taxId: '', address: '', bankName: '', bankAccount: '', accountName: '', targetMarginPercent: 20 }
  const uninvoiced = [
    { paymentId: 31, milestoneId: 2, caseId: 1, caseName: '王宅', name: '第 1 期', kind: 'construction', amount: 300000, paidOn: '2026-11-28', method: 'transfer', accountLast5: '54321' },
    { paymentId: 32, milestoneId: 7, caseId: 3, caseName: '林宅', name: '設計費', kind: 'design', amount: 60000, paidOn: '2026-12-03', method: '', accountLast5: '' },
  ]

  function stubMoney(issuesInvoices: boolean, path = '/money') {
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.includes('/api/studio')) return respond({ ...studio, issuesInvoices })
      if (url.includes('/api/uninvoiced-payments?month=2026-12')) return respond([uninvoiced[1]])
      if (url.includes('/api/uninvoiced-payments')) return respond(uninvoiced)
      if (url.includes('/api/payment-records/') && init?.method === 'PUT') return respond({})
      if (url.includes('/api/cases') || url.includes('/api/crew-contacts')) return respond([])
      return respond(overview)
    })
    vi.stubGlobal('fetch', fetchMock)
    render(
      <MemoryRouter initialEntries={[path]}>
        <ReceivablesPage />
      </MemoryRouter>,
    )
    return fetchMock
  }

  it('links to the tax period report only when the studio issues invoices', async () => {
    stubMoney(true)
    expect(await screen.findByRole('link', { name: '營業稅' })).toHaveAttribute('href', '/money/tax')
  })

  it('links to the annual summary', async () => {
    stubMoney(false)
    expect(await screen.findByRole('link', { name: '年度總表' })).toHaveAttribute('href', '/money/year')
    expect(screen.getByRole('link', { name: '付款對象' })).toHaveAttribute('href', '/money/payees')
    expect(screen.getByRole('link', { name: '今年賺到哪了' })).toHaveAttribute('href', '/money/goal')
  })

  it('offers the year-end close check from November to February', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2027-01-10T04:00:00Z'))
    try {
      stubMoney(false)
      expect(await screen.findByRole('link', { name: '年底結帳檢查（2026）' })).toHaveAttribute('href', '/money/year-end?year=2026')
    } finally {
      vi.useRealTimers()
    }
  })

  it('hides the year-end close check outside the closing season', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-06-10T04:00:00Z'))
    try {
      stubMoney(false)
      await screen.findByRole('link', { name: '年度總表' })
      expect(screen.queryByRole('link', { name: /年底結帳檢查/ })).not.toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('scrolls to the uninvoiced list when opened from the tax period report', async () => {
    const scrolled: Element[] = []
    const originalScroll = Element.prototype.scrollIntoView
    Element.prototype.scrollIntoView = function (this: Element) {
      scrolled.push(this)
    }
    try {
      stubMoney(true, '/money#uninvoiced')
      const section = await screen.findByRole('region', { name: '還沒開發票' })
      await waitFor(() => expect(scrolled).toEqual([section]))
    } finally {
      Element.prototype.scrollIntoView = originalScroll
    }
  })

  it('shows nothing about invoices when the studio does not issue them', async () => {
    const fetchMock = stubMoney(false)
    await screen.findByRole('region', { name: '該收的錢' })
    await waitFor(() => expect(fetchMock.mock.calls.some(([url]) => String(url).includes('/api/studio'))).toBe(true))
    expect(screen.queryByRole('region', { name: '還沒開發票' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: '營業稅' })).not.toBeInTheDocument()
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes('/api/uninvoiced-payments'))).toBe(false)
  })

  it('lists received payments without an invoice number, oldest first, and fills one inline', async () => {
    const fetchMock = stubMoney(true, '/money#uninvoiced')
    const section = await screen.findByRole('region', { name: '還沒開發票' })
    await within(section).findByText('王宅・第 1 期')
    expect(within(section).getByText(/^2 筆・/)).toBeInTheDocument()
    const titles = within(section).getAllByText(/^(王|林)宅・/).map((node) => node.textContent)
    expect(titles).toEqual(['王宅・第 1 期', '林宅・設計費'])
    expect(within(section).getByText('2026/11/28 收款')).toBeInTheDocument()
    expect(within(section).getByRole('link', { name: /王宅・第 1 期/ })).toHaveAttribute('href', '/cases/1?tab=payments#payment-2')

    const field = within(section).getByRole('textbox', { name: '王宅・第 1 期 發票號碼' })
    const save = within(section).getAllByRole('button', { name: '儲存' })[0]
    expect(save).toBeDisabled()
    fireEvent.change(field, { target: { value: ' AB-12345678 ' } })
    fireEvent.click(save)

    await waitFor(() => expect(within(section).queryByText('王宅・第 1 期')).not.toBeInTheDocument())
    const put = fetchMock.mock.calls.find(([url, init]) => String(url).includes('/api/payment-records/31') && init?.method === 'PUT')
    expect(JSON.parse(String(put?.[1]?.body))).toEqual({ method: 'transfer', accountLast5: '54321', receiptNo: 'AB-12345678', invoiceNotNeeded: false })
    expect(within(section).getByText(/^1 筆・/)).toBeInTheDocument()
  })

  it('marks a payment as needing no invoice so it leaves the list', async () => {
    const fetchMock = stubMoney(true, '/money#uninvoiced')
    const section = await screen.findByRole('region', { name: '還沒開發票' })
    await within(section).findByText('林宅・設計費')
    fireEvent.change(within(section).getByRole('textbox', { name: '林宅・設計費 發票號碼' }), { target: { value: '打一半' } })
    fireEvent.click(within(section).getByRole('button', { name: '林宅・設計費 不用開發票' }))
    await waitFor(() => expect(within(section).queryByText('林宅・設計費')).not.toBeInTheDocument())
    const put = fetchMock.mock.calls.find(([url, init]) => String(url).includes('/api/payment-records/32') && init?.method === 'PUT')
    expect(JSON.parse(String(put?.[1]?.body))).toEqual({ method: '', accountLast5: '', receiptNo: '', invoiceNotNeeded: true })
    expect(within(section).getByText(/^1 筆・/)).toBeInTheDocument()
  })

  it('says how many uninvoiced payments already have the client invoice info', async () => {
    uninvoiced[0] = { ...uninvoiced[0], invoiceInfo: { buyerType: 'personal', buyerName: '王小明', taxId: '', carrier: '', source: 'client', updatedAt: null } } as (typeof uninvoiced)[0]
    try {
      stubMoney(true, '/money#uninvoiced')
      expect(await screen.findByText('1 筆已有業主發票資訊')).toBeInTheDocument()
    } finally {
      uninvoiced[0] = { ...uninvoiced[0], invoiceInfo: undefined } as (typeof uninvoiced)[0]
    }
  })

  it('copies the invoice details with the buyer and the tax split', async () => {
    const writeText = vi.fn(() => Promise.resolve())
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } })
    uninvoiced[0] = { ...uninvoiced[0], amount: 105000, clientName: '王小明', invoiceInfo: { buyerType: 'company', buyerName: 'XX股份有限公司', taxId: '22099131', carrier: '', source: 'client', updatedAt: null } } as (typeof uninvoiced)[0]
    try {
      stubMoney(true, '/money#uninvoiced')
      const section = await screen.findByRole('region', { name: '還沒開發票' })
      expect(await within(section).findByText(/統編 22099131（業主填寫）/)).toBeInTheDocument()
      expect(within(section).getByText('還沒填發票資訊')).toBeInTheDocument()
      fireEvent.click(within(section).getByRole('button', { name: '複製開票資料：王宅・第 1 期' }))
      await waitFor(() => expect(writeText).toHaveBeenCalledWith('買受人：XX股份有限公司\n統一編號：22099131\n品名：室內裝修工程款（第 1 期）\n金額（含稅）：NT$ 105,000\n銷售額：100,000\n稅額：5,000'))
      expect(await within(section).findByRole('button', { name: '已複製：王宅・第 1 期' })).toHaveTextContent('已複製')
    } finally {
      uninvoiced[0] = { ...uninvoiced[0], amount: 300000, invoiceInfo: undefined } as (typeof uninvoiced)[0]
    }
  })

  it('filters uninvoiced payments by month, one tap from every month to this one', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-15T04:00:00Z') })
    try {
      stubMoney(true, '/money#uninvoiced')
      const section = await screen.findByRole('region', { name: '還沒開發票' })
      await within(section).findByText('王宅・第 1 期')
      expect(within(section).getByLabelText('收款月份')).toHaveDisplayValue('全部月份')
      fireEvent.click(within(section).getByRole('button', { name: '上一個月：2026 年 12 月' }))
      await waitFor(() => expect(within(section).queryByText('王宅・第 1 期')).not.toBeInTheDocument())
      expect(within(section).getByText('林宅・設計費')).toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('folds the uninvoiced list with its count and total until it is opened', async () => {
    stubMoney(true)
    const section = await screen.findByRole('region', { name: '還沒開發票' })
    expect(await within(section).findByText(/^2 筆・/)).toHaveTextContent(/2 筆・NT\$ [\d,]+/)
    expect(section.querySelector('details')).not.toHaveAttribute('open')
    fireEvent.click(within(section).getByRole('heading', { name: '還沒開發票' }))
    await waitFor(() => expect(section.querySelector('details')).toHaveAttribute('open'))
  })

  it('counts the uninvoiced list down as numbers are filled and drops it when none is left', async () => {
    stubMoney(true, '/money#uninvoiced')
    const section = await screen.findByRole('region', { name: '還沒開發票' })
    const month = screen.getByRole('region', { name: '每月收支' })
    expect(section.compareDocumentPosition(month) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    fireEvent.click(await within(section).findByRole('button', { name: '林宅・設計費 不用開發票' }))
    await within(section).findByText(/^1 筆・/)
    fireEvent.click(within(section).getByRole('button', { name: '王宅・第 1 期 不用開發票' }))
    expect(await within(section).findByText('每筆收款都填好發票號碼了。')).toBeInTheDocument()
    fireEvent.click(within(section).getByRole('heading', { name: '還沒開發票' }))
    await waitFor(() => expect(screen.queryByRole('region', { name: '還沒開發票' })).toBeNull())
  })

  it('normalizes a typed uniform invoice number and hints when the format is off', async () => {
    const fetchMock = stubMoney(true, '/money#uninvoiced')
    const section = await screen.findByRole('region', { name: '還沒開發票' })
    const field = await within(section).findByRole('textbox', { name: '王宅・第 1 期 發票號碼' })
    fireEvent.focus(field)
    fireEvent.change(field, { target: { value: '收據12' } })
    fireEvent.blur(field)
    expect(within(section).getByText('統一發票號碼是 2 個英文字母加 8 個數字')).toBeInTheDocument()
    expect(field).toHaveValue('收據12')
    fireEvent.change(field, { target: { value: 'ab12345678' } })
    fireEvent.blur(field)
    expect(field).toHaveValue('AB-12345678')
    expect(within(section).queryByText('統一發票號碼是 2 個英文字母加 8 個數字')).not.toBeInTheDocument()
    fireEvent.change(field, { target: { value: 'cd 87654321' } })
    fireEvent.click(within(section).getAllByRole('button', { name: '儲存' })[0])
    await waitFor(() => expect(within(section).queryByText('王宅・第 1 期')).not.toBeInTheDocument())
    const put = fetchMock.mock.calls.find(([url, init]) => String(url).includes('/api/payment-records/31') && init?.method === 'PUT')
    expect(JSON.parse(String(put?.[1]?.body))).toMatchObject({ receiptNo: 'CD-87654321' })
  })

  it('goes from one invoice number to the next on a laptop, with Enter and with the arrows', async () => {
    stubScreenWidth(1280)
    const fetchMock = stubMoney(true, '/money#uninvoiced')
    const section = await screen.findByRole('region', { name: '還沒開發票' })
    const first = await within(section).findByRole('textbox', { name: '王宅・第 1 期 發票號碼' })
    const second = within(section).getByRole('textbox', { name: '林宅・設計費 發票號碼' })
    first.focus()
    fireEvent.keyDown(first, { key: 'ArrowDown' })
    expect(second).toHaveFocus()
    fireEvent.keyDown(second, { key: 'ArrowUp' })
    expect(first).toHaveFocus()
    fireEvent.change(first, { target: { value: 'AB-12345678' } })
    fireEvent.submit(first.closest('form') ?? first)
    await waitFor(() => expect(within(section).queryByText('王宅・第 1 期')).not.toBeInTheDocument())
    expect(second).toHaveFocus()
    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === 'PUT')).toHaveLength(1)
  })
})
