import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { todayInTaipei } from '../lib/format.ts'
import { addDays } from '../lib/schedule.ts'
import { forgetIssuesInvoices } from '../lib/receiptNo.ts'
import type { Case, CrewContact, ReceivablesOverview, StopNotice } from '../api/types.ts'
import ReceivablesPage from './ReceivablesPage.tsx'
import { completeStudio } from '../test/studio.ts'
import { heldServer } from '../test/heldServer.ts'
import { settleEffects } from '../test/settle.ts'

const overview: ReceivablesOverview = {
  month: '2026-12',
  collectedThisMonth: 150000,
  collectedLastMonth: 300000,
  outstanding: 400000,
  overdue: 400000,
  unbilled: 350000,
  spentThisMonth: 129000,
  spentLastMonth: 80000,
  payables: [{ expenseId: 9, caseId: 1, caseName: '王宅', payee: '阿明', trade: '水電', amount: 30000, spentOn: '2026-12-03', paidOn: '', note: '' }],
  margins: [{ caseId: 1, caseName: '王宅', contractTotal: 1000000, expenseTotal: 200000, estimatedCost: 700000, expectedCost: 750000, unknownTrades: 0, completed: false }],
  receivables: [
    { milestoneId: 2, caseId: 1, caseName: '王宅', name: '第 2 期', amount: 400000, requestedAt: '2026-12-01T02:00:00Z', daysOutstanding: 19, status: 'overdue' },
  ],
  retentionDue: [],
  collections: [],
  recentlyPaid: [],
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
    const late = { ...overview, receivables: [{ ...overview.receivables[0], dueOn: '2026-12-08', daysOverdue: 12 }] }
    const server = heldServer({ 'GET /receivables': { body: late }, 'GET /studio': { body: completeStudio }, 'GET /': { body: [] } })
    const release = server.hold('GET /studio')
    render(
      <MemoryRouter>
        <ReceivablesPage />
      </MemoryRouter>,
    )
    const section = await screen.findByRole('region', { name: '逾期未付' })
    expect(within(section).getByRole('button', { name: '處理中…' })).toBeDisabled()
    expect(within(section).queryByRole('link', { name: '傳催款訊息' })).toBeNull()
    release()
    const nudge = await within(section).findByRole('link', { name: '傳催款訊息' })
    expect(new URL(nudge.getAttribute('href') ?? '').searchParams.get('text')).toContain(completeStudio.bankAccount)
  })

  it('shows no elapsed days for a request dated in the future', async () => {
    const future = { ...overview, receivables: [{ ...overview.receivables[0], requestedAt: '2027-02-04T02:00:00Z', daysOutstanding: -47, status: 'requested' as const }] }
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => respond(String(input).includes('/api/cases') ? [] : future)),
    )
    render(
      <MemoryRouter>
        <ReceivablesPage />
      </MemoryRouter>,
    )

    expect(await screen.findByText('2027/2/4 請款')).toBeInTheDocument()
    expect(screen.queryByText(/-47/)).toBeNull()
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

    expect(await screen.findByText('王宅・第 2 期')).toBeInTheDocument()
    expect(screen.getByText('逾期未付')).toBeInTheDocument()
    expect(screen.getByText('2026/12/1 請款，已 19 天')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /王宅・第 2 期/ })).toHaveAttribute('href', '/cases/1?tab=payments')
    expect(screen.getByText('這個月還沒有記錄收款。')).toBeInTheDocument()
    expect(screen.getAllByText('12 月已收')).toHaveLength(2)
    expect(screen.getByText('12 月收到減付出')).toBeInTheDocument()
    expect(screen.getByText('不是賺的錢，毛利看下面')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /王宅・水電.*2026\/12\/3/ })).toHaveAttribute('href', '/cases/1?tab=expenses')
    const statement = screen.getByRole('link', { name: '傳對帳明細給阿明' })
    expect(new URL(statement.getAttribute('href') ?? '').searchParams.get('text')).toContain('阿明師傅您好，目前還沒付給您的款項')
    expect(screen.getByText('NT$ 21,000')).toBeInTheDocument()
    const margin = screen.getByRole('link', { name: /王宅.*預估毛利（25%）/ })
    expect(margin).toHaveAttribute('href', '/cases/1?tab=expenses#profit')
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

    const accepted = await screen.findByRole('link', { name: /王宅.*實際毛利（25%）/ })
    expect(accepted).toHaveAttribute('href', '/cases/1?tab=expenses#cost-variance')
    expect(within(accepted).getByText('看各工種預估成本對照')).toBeInTheDocument()
    expect(within(accepted).getByText(/報價毛利最多（30%）/)).toBeInTheDocument()
    const uncosted = screen.getByRole('link', { name: /林宅/ })
    expect(uncosted).toHaveAttribute('href', '/cases/2?tab=expenses#profit')
    expect(within(uncosted).queryByText('看各工種預估成本對照')).toBeNull()
    expect(within(uncosted).getByText('預估毛利：還算不出來')).toBeInTheDocument()
    const partly = screen.getByRole('link', { name: /張宅.*預估毛利最多（60%）/ })
    expect(partly).toHaveTextContent('少算 1 個工種，水電材料費還沒記齊，已記支出 NT$ 60,000')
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
    const section = await screen.findByRole('region', { name: '保留款可以請款了' })
    expect(section).toHaveTextContent('驗收後 12 個月，2027/12/1 起可請款')
    expect(screen.getByRole('link', { name: /林宅・保固金/ })).toHaveAttribute('href', '/cases/3?tab=payments')
  })

  it('lists milestones whose billing condition is met with their total', async () => {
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
    const section = await screen.findByRole('region', { name: '可以請款' })
    expect(section).toHaveTextContent('請款條件已達成，共 NT$ 500,000')
    expect(within(section).getByRole('link', { name: /林宅・第 2 期.*2026\/12\/10 「木作」全部完工/ })).toHaveAttribute('href', '/cases/3?tab=payments#billing-due')
    expect(within(section).getByRole('link', { name: /陳宅・尾款.*業主已驗收/ })).toHaveAttribute('href', '/cases/4?tab=payments#billing-due')
    expect(within(section).getByRole('link', { name: /王宅・木作進場.*「木作」已進場/ })).toHaveAttribute('href', '/cases/5?tab=payments#billing-due')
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
    const section = await screen.findByRole('region', { name: '可以請款' })
    expect(within(section).queryByRole('button', { name: /陳宅一起請款/ })).toBeNull()
    fireEvent.click(within(section).getByRole('button', { name: /^林宅一起請款（2 期）NT\$ [\d,]+$/ }))
    fireEvent.click(await within(section).findByRole('button', { name: '確定請款 2 期' }))
    expect(await within(section).findByText('已請款 2 期，共 NT$ 500,000，傳一則給業主')).toBeInTheDocument()
    expect(requests).toEqual(['/api/payments/11/request', '/api/payments/13/request'])
    expect(within(section).getAllByText('已請款')).toHaveLength(2)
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
    const cards = await screen.findAllByRole('region', { name: '停工前可以請的款' })
    expect(cards).toHaveLength(1)
    expect(cards[0]).toHaveTextContent('春節停工公告')
    expect(cards[0]).toHaveTextContent('20 天後開始')
    expect(cards[0]).toHaveTextContent('林宅・第 1 期 開工款')
    expect(within(cards[0]).getByText('停工前可請合計').parentElement).toHaveTextContent('NT$ 550,000')
    expect(cards[0]).toHaveTextContent('其中現在就可以請 NT$ 300,000')
    expect(within(cards[0]).getByRole('link', { name: '到停工公告請款與通知' })).toHaveAttribute('href', '/studio/stop-notices')
  })

  it('hides the billing-ready section when nothing is ready', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => respond(String(input).includes('/api/cases') ? [] : { ...overview, billingReady: [] })),
    )
    render(
      <MemoryRouter>
        <ReceivablesPage />
      </MemoryRouter>,
    )
    await screen.findByRole('region', { name: '待收款' })
    expect(screen.queryByRole('region', { name: '可以請款' })).not.toBeInTheDocument()
  })

  it('reminds about advances not yet billed and tags advance receivables', async () => {
    const withAdvances: ReceivablesOverview = {
      ...overview,
      receivables: [{ ...overview.receivables[0], milestoneId: 8, name: '代墊款（冰箱）', amount: 32000, kind: 'advance' }],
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
    const section = await screen.findByRole('region', { name: '代墊款還沒請' })
    expect(within(section).getByRole('link', { name: /林宅.*2 筆代墊未請款/ })).toHaveAttribute('href', '/cases/3?tab=payments')
    expect(within(screen.getByRole('region', { name: '待收款' })).getByText('代墊')).toBeInTheDocument()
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
      receivables: [{ ...overview.receivables[0], amount: 4920, paidAmount: 30000, status: 'partial' }],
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
    const section = await screen.findByRole('region', { name: '待收款' })
    expect(within(section).getByText('部分收款')).toBeInTheDocument()
    expect(within(section).getByText('已收 NT$ 30,000，尚差 NT$ 4,920')).toBeInTheDocument()
  })

  it('splits this month collections by payment method', async () => {
    const withCollections: ReceivablesOverview = {
      ...overview,
      collections: [
        { milestoneId: 3, caseId: 1, caseName: '王宅', name: '第 1 期', paidAmount: 100000, paidAt: '2026-12-05T02:00:00Z', method: 'transfer' },
        { milestoneId: 4, caseId: 1, caseName: '王宅', name: '追加', paidAmount: 50000, paidAt: '2026-12-06T02:00:00Z', method: '' },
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
    expect(screen.getByText('已扣退給業主的款項')).toBeInTheDocument()
  })

  it('hides the retention section when nothing is due', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => respond(String(input).includes('/api/cases') ? [] : overview)),
    )
    render(
      <MemoryRouter>
        <ReceivablesPage />
      </MemoryRouter>,
    )
    await screen.findByText('王宅・第 2 期')
    expect(screen.queryByRole('region', { name: '保留款可以請款了' })).not.toBeInTheDocument()
    expect(screen.queryByRole('region', { name: '代墊款還沒請' })).not.toBeInTheDocument()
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
    expect(screen.getByRole('link', { name: /未來 60 天現金流/ })).toHaveAttribute('href', '/money/cash-flow')
    expect(screen.getByRole('link', { name: /對帳.*貼上網銀/ })).toHaveAttribute('href', '/money/reconcile')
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
      <MemoryRouter>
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
    await waitFor(() => expect(screen.queryByRole('region', { name: '應付款' })).toBeNull())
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
      await screen.findByRole('region', { name: '應付款' })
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
      const payables = await screen.findByRole('region', { name: '應付款' })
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
        <MemoryRouter>
          <ReceivablesPage />
        </MemoryRouter>,
      )
      const payables = await screen.findByRole('region', { name: '應付款' })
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

  it('opens the expense form of the picked case', async () => {
    const cases = [
      { id: 1, name: '王宅' },
      { id: 7, name: '林辦公室' },
    ] as Case[]
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => respond(String(input).includes('/api/cases') ? cases : overview)),
    )
    render(
      <MemoryRouter initialEntries={['/money']}>
        <Routes>
          <Route path="/money" element={<ReceivablesPage />} />
          <Route path="*" element={<CurrentLocation />} />
        </Routes>
      </MemoryRouter>,
    )
    fireEvent.change(await screen.findByLabelText('案件'), { target: { value: '7' } })
    fireEvent.click(screen.getByRole('button', { name: '＋ 記支出' }))
    expect(screen.getByTestId('location')).toHaveTextContent('/cases/7?tab=expenses&add=expense')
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
      <MemoryRouter initialEntries={['/money']}>
        <Routes>
          <Route path="/money" element={<ReceivablesPage />} />
          <Route path="/crews/:crewId" element={<CurrentLocation />} />
        </Routes>
      </MemoryRouter>,
    )
    expect(await screen.findByRole('link', { name: '水電阿明（阿明）：看通訊錄' })).toHaveAttribute('href', '/crews/7')
    expect(screen.getByRole('link', { name: /師傅通訊錄/ })).toHaveAttribute('href', '/crews')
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
    const section = await screen.findByRole('region', { name: '逾期未付' })
    const rows = within(section).getAllByRole('listitem')
    expect(rows).toHaveLength(2)
    expect(within(rows[0]).getByText('原訂 12/8（二）付款，逾期 12 天')).toBeInTheDocument()
    expect(within(rows[0]).getByText('已收 NT$ 300,000，尚差 NT$ 100,000')).toBeInTheDocument()
    expect(within(rows[0]).getByText('上次提醒 12/10 09:05')).toBeInTheDocument()
    expect(within(rows[1]).getByText('業主已回報匯款，待確認')).toBeInTheDocument()
    expect(within(rows[1]).queryByRole('link', { name: /催款/ })).toBeNull()
    const nudge = await within(rows[0]).findByRole('link', { name: '再傳催款訊息' })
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
    expect(await screen.findByRole('link', { name: '營業稅期別（報 401 參考）' })).toHaveAttribute('href', '/money/tax')
  })

  it('links to the annual summary', async () => {
    stubMoney(false)
    expect(await screen.findByRole('link', { name: '年度收支總表（報稅、對帳）' })).toHaveAttribute('href', '/money/year')
    expect(screen.getByRole('link', { name: '付款對象年度彙總（扣繳憑單）' })).toHaveAttribute('href', '/money/payees')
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
      await screen.findByRole('link', { name: '年度收支總表（報稅、對帳）' })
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
    expect(await screen.findByText('王宅・第 2 期')).toBeInTheDocument()
    await waitFor(() => expect(fetchMock.mock.calls.some(([url]) => String(url).includes('/api/studio'))).toBe(true))
    expect(screen.queryByRole('region', { name: '還沒開發票' })).not.toBeInTheDocument()
    expect(screen.queryByText(/筆收款還沒開發票/)).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /營業稅期別/ })).not.toBeInTheDocument()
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
    expect(within(section).getByRole('link', { name: /王宅・第 1 期/ })).toHaveAttribute('href', '/cases/1?tab=payments')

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
      expect(await screen.findByText('2 筆收款還沒開發票，其中 1 筆已有業主發票資訊')).toBeInTheDocument()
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

  it('filters uninvoiced payments by month', async () => {
    stubMoney(true, '/money#uninvoiced')
    const section = await screen.findByRole('region', { name: '還沒開發票' })
    await within(section).findByText('王宅・第 1 期')
    fireEvent.change(within(section).getByLabelText('收款月份（不選就是全部）'), { target: { value: '2026-12' } })
    await waitFor(() => expect(within(section).queryByText('王宅・第 1 期')).not.toBeInTheDocument())
    expect(within(section).getByText('林宅・設計費')).toBeInTheDocument()
  })

  it('folds the uninvoiced list with its count and total until it is opened', async () => {
    stubMoney(true)
    const section = await screen.findByRole('region', { name: '還沒開發票' })
    expect(await within(section).findByText(/^2 筆・/)).toHaveTextContent(/2 筆・NT\$ [\d,]+/)
    expect(section.querySelector('details')).not.toHaveAttribute('open')
    fireEvent.click(within(section).getByRole('heading', { name: '還沒開發票' }))
    await waitFor(() => expect(section.querySelector('details')).toHaveAttribute('open'))
  })

  it('puts a jump to the uninvoiced list at the top that counts down as numbers are filled', async () => {
    const scrolled: Element[] = []
    Element.prototype.scrollIntoView = function (this: Element) {
      scrolled.push(this)
    }
    stubMoney(true)
    const jump = await screen.findByText('2 筆收款還沒開發票')
    const figures = screen.getByRole('region', { name: '收款總覽' })
    expect(jump.compareDocumentPosition(figures) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '去填號碼' }))
    const section = screen.getByRole('region', { name: '還沒開發票' })
    expect(scrolled).toEqual([section])

    fireEvent.click(within(section).getByRole('button', { name: '林宅・設計費 不用開發票' }))
    expect(await screen.findByText('1 筆收款還沒開發票')).toBeInTheDocument()
    fireEvent.change(within(section).getByLabelText('收款月份（不選就是全部）'), { target: { value: '2026-12' } })
    await waitFor(() => expect(within(section).queryByText('王宅・第 1 期')).not.toBeInTheDocument())
    expect(screen.getByText('1 筆收款還沒開發票')).toBeInTheDocument()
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
})
