import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { MonthlyReport } from '../api/types.ts'
import MonthlyReportPage from './MonthlyReportPage.tsx'

const report: MonthlyReport = {
  month: '2026-11',
  from: '2026-11-01',
  to: '2026-11-30',
  asOf: '2026-11-30',
  studio: {
    name: '木作設計',
    phone: '0912-345-678',
    lineId: '',
    taxId: '12345678',
    address: '台北市信義區',
    bankName: '',
    bankAccount: '',
    accountName: '',
    targetMarginPercent: 20,
  },
  received: 300000,
  spent: 80000,
  net: 220000,
  unpaid: 30000,
  outstanding: 400000,
  overdue: 400000,
  retentionDue: 50000,
  collections: [
    { paymentId: 1, milestoneId: 1, caseId: 1, caseName: '王宅', clientName: '王先生', name: '第 1 期', paidOn: '2026-11-30', paidAmount: 300000, receiptNo: 'AB-11111111', method: 'transfer', accountLast5: '54321' },
  ],
  expenses: [{ expenseId: 1, caseId: 1, caseName: '王宅', spentOn: '2026-10-28', paidOn: '2026-11-03', payee: '阿明', trade: '水電', amount: 80000, paid: true }],
  unpaidExpenses: [
    { expenseId: 2, caseId: 1, caseName: '王宅', spentOn: '2026-11-29', paidOn: '', payee: '冠軍建材', trade: '', amount: 30000, paid: false },
    { expenseId: 3, caseId: 1, caseName: '王宅', spentOn: '2026-11-30', paidOn: '2026-12-02', payee: '陳師傅', trade: '', amount: 5000, paid: true },
  ],
  payees: [{ payee: '阿明', trade: '水電', amount: 80000, count: 1 }],
  cases: [{ caseId: 1, caseName: '王宅', received: 300000, spent: 80000, net: 220000 }],
  receivables: [
    { milestoneId: 2, caseId: 1, caseName: '王宅', name: '第 2 期', amount: 400000, requestedAt: '2026-11-01T02:00:00Z', daysOutstanding: 29, status: 'overdue', dueOn: '2026-11-08' },
  ],
  retention: [{ milestoneId: 3, caseId: 2, caseName: '林宅', name: '保留款', amount: 50000, retentionMonths: 6, dueOn: '2026-11-20' }],
}

function CurrentLocation() {
  const location = useLocation()
  return <p data-testid="location">{location.pathname + location.search}</p>
}

function renderPage(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route
          path="/money/report"
          element={
            <>
              <MonthlyReportPage />
              <CurrentLocation />
            </>
          }
        />
      </Routes>
    </MemoryRouter>,
  )
}

describe('MonthlyReportPage', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('shows the month totals, receipts, cash margin and receivables', async () => {
    const fetchMock = vi.fn(() => Promise.resolve(new Response(JSON.stringify(report), { headers: { 'Content-Type': 'application/json' } })))
    vi.stubGlobal('fetch', fetchMock)
    renderPage('/money/report?month=2026-11')

    expect(await screen.findByRole('heading', { name: '2026 年 11 月 收支月報' })).toBeInTheDocument()
    expect(String(fetchMock.mock.calls[0][0 as never])).toBe('/api/reports/monthly?month=2026-11')
    expect(screen.getByText('木作設計')).toBeInTheDocument()
    expect(screen.getByText(/電話 0912-345-678.*統編 12345678/)).toBeInTheDocument()
    const summary = screen.getByLabelText('月報摘要')
    expect(within(summary).getByText('NT$ 220,000')).toBeInTheDocument()
    expect(within(summary).getByText(/其中逾期/)).toBeInTheDocument()
    expect(within(screen.getByLabelText('收款明細')).getByText('AB-11111111')).toBeInTheDocument()
    expect(within(screen.getByLabelText('收款明細')).getByText('匯款（末五碼 54321）')).toBeInTheDocument()
    const paid = within(screen.getByLabelText('支出明細'))
    expect(paid.getByText('11/3')).toBeInTheDocument()
    expect(paid.getByText('支出日 10/28')).toBeInTheDocument()
    expect(within(summary).getByText('本月發生未付')).toBeInTheDocument()
    const unpaid = within(screen.getByLabelText('本月發生未付'))
    expect(unpaid.getByText('未付')).toBeInTheDocument()
    expect(unpaid.getByText('之後於 12/2 付清')).toBeInTheDocument()
    expect(within(screen.getByLabelText('期末應收')).getByText('逾期，29 天')).toBeInTheDocument()
    expect(within(screen.getByLabelText('保留款可請款')).getByRole('cell', { name: '林宅・保留款' })).toBeInTheDocument()
  })

  it('lists cases accepted this month with estimated against actual margin', async () => {
    const withAccepted: MonthlyReport = {
      ...report,
      acceptedCases: [
        { caseId: 1, caseName: '王宅', acceptedOn: '2026-11-10', contractTotal: 1050000, contractTax: 50000, estimatedCost: 700000, missingCostItems: 0, expenseTotal: 750000 },
        { caseId: 2, caseName: '林宅', acceptedOn: '2026-11-20', contractTotal: 500000, estimatedCost: 300000, missingCostItems: 2, expenseTotal: 250000 },
        { caseId: 3, caseName: '陳宅', acceptedOn: '2026-11-25', contractTotal: 500000, estimatedCost: 300000, missingCostItems: 0, expenseTotal: 80000, finishedCost: 300000, costsIncomplete: true },
      ],
    }
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify(withAccepted), { headers: { 'Content-Type': 'application/json' } }))))
    renderPage('/money/report?month=2026-11')
    const section = await screen.findByRole('region', { name: '本月驗收案件毛利' })
    const rows = within(section).getAllByRole('row')
    expect(rows.map((row) => row.textContent)).toEqual([
      '案件合約報價毛利實際毛利',
      '王宅11/10 驗收1,050,000300,00030%扣營業稅 50,000扣成本 700,000250,00025%扣營業稅 50,000扣支出 750,000',
      '林宅11/20 驗收2 項沒填成本500,000最多 200,00040%扣成本 300,000250,00050%扣支出 250,000',
      '陳宅11/25 驗收500,000200,00040%扣成本 300,000約 200,000支出還沒記齊扣支出 80,000扣還沒記的支出 220,000',
      '合計2,050,000最多 700,00035%扣營業稅 50,000扣成本 1,300,000約 700,000支出還沒記齊扣營業稅 50,000扣支出 1,080,000扣還沒記的支出 220,000',
    ])
    expect(within(rows[1]).getAllByRole('cell')[3]).toHaveClass('text-danger')
    expect(within(rows[2]).getAllByRole('cell')[3]).not.toHaveClass('text-danger')
    const download = within(section).getByRole('link', { name: '下載驗收案件毛利 CSV' })
    expect(download).toHaveAttribute('href', '/api/reports/accepted-margins.csv?month=2026-11')
    expect(download).toHaveClass('no-print')
  })

  it('leaves the estimated total blank when an accepted case has no costs, and says when none were accepted', async () => {
    const uncosted: MonthlyReport = {
      ...report,
      acceptedCases: [
        { caseId: 1, caseName: '王宅', acceptedOn: '2026-11-10', contractTotal: 1000000, estimatedCost: 700000, missingCostItems: 0, expenseTotal: 650000 },
        { caseId: 2, caseName: '林宅', acceptedOn: '2026-11-20', contractTotal: 500000, estimatedCost: 0, missingCostItems: 3, expenseTotal: 250000 },
      ],
    }
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify(uncosted), { headers: { 'Content-Type': 'application/json' } }))))
    const { unmount } = renderPage('/money/report?month=2026-11')
    const section = await screen.findByRole('region', { name: '本月驗收案件毛利' })
    const total = within(section).getAllByRole('row').at(-1)
    expect(total?.textContent).toBe('合計1,500,000沒填成本成本 700,000600,00040%扣支出 900,000')
    expect(within(section).getByText('有 1 個案件報價沒填成本，報價毛利不列合計。')).toBeInTheDocument()
    unmount()

    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify(report), { headers: { 'Content-Type': 'application/json' } }))))
    renderPage('/money/report?month=2026-11')
    const empty = await screen.findByRole('region', { name: '本月驗收案件毛利' })
    expect(within(empty).getByText('本月沒有驗收的案件。')).toBeInTheDocument()
    expect(within(empty).queryByRole('link', { name: '下載驗收案件毛利 CSV' })).toBeNull()
  })

  it('keeps one row per payment when one installment was paid in parts', async () => {
    const complaints = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const parts = [report.collections[0], { ...report.collections[0], paymentId: 2, paidAmount: 1 }]
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify({ ...report, collections: parts }), { headers: { 'Content-Type': 'application/json' } }))))
    renderPage('/money/report?month=2026-11')
    expect(within(await screen.findByRole('region', { name: '收款明細' })).getAllByRole('row')).toHaveLength(3)
    expect(complaints).not.toHaveBeenCalled()
    complaints.mockRestore()
  })

  it('subtotals the month collections by payment method', async () => {
    const withMethods: MonthlyReport = {
      ...report,
      receivedByMethod: [
        { method: 'transfer', amount: 250000, count: 2 },
        { method: 'cash', amount: 30000, count: 1 },
        { method: '', amount: 20000, count: 1 },
      ],
    }
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify(withMethods), { headers: { 'Content-Type': 'application/json' } }))))
    renderPage('/money/report?month=2026-11')
    const section = await screen.findByRole('region', { name: '收款依付款方式' })
    const rows = within(section).getAllByRole('row').map((row) => row.textContent)
    expect(rows).toEqual(['付款方式筆數金額', '匯款2250,000', '現金130,000', '未記錄120,000', '合計1300,000'])
  })

  it('omits the method subtotal when the month has no collections', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify({ ...report, receivedByMethod: [] }), { headers: { 'Content-Type': 'application/json' } }))))
    renderPage('/money/report?month=2026-11')
    expect(await screen.findByRole('heading', { name: '2026 年 11 月 收支月報' })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: '收款依付款方式' })).toBeNull()
  })

  it('counts the month collections still waiting for an invoice when the studio issues invoices', async () => {
    const withInvoices: MonthlyReport = {
      ...report,
      studio: { ...report.studio, issuesInvoices: true },
      uninvoicedCount: 2,
      uninvoicedTotal: 45000,
      collections: [...report.collections, { paymentId: 2, milestoneId: 9, caseId: 1, caseName: '王宅', clientName: '', name: '代墊款', paidOn: '2026-11-30', paidAmount: 32000, receiptNo: '', advance: true, invoiceNotNeeded: true }],
    }
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify(withInvoices), { headers: { 'Content-Type': 'application/json' } }))))
    renderPage('/money/report?month=2026-11')
    const section = await screen.findByRole('region', { name: '還沒開發票' })
    expect(section).toHaveTextContent('2 筆，共 45,000 元')
    expect(within(screen.getByLabelText('收款明細')).getByText('不用開')).toBeInTheDocument()
  })

  it('says every collection is invoiced, and hides the section for studios without invoices', async () => {
    const done: MonthlyReport = { ...report, studio: { ...report.studio, issuesInvoices: true }, uninvoicedCount: 0, uninvoicedTotal: 0 }
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify(done), { headers: { 'Content-Type': 'application/json' } }))))
    const { unmount } = renderPage('/money/report?month=2026-11')
    expect(await within(await screen.findByRole('region', { name: '還沒開發票' })).findByText('本月收款都開好發票了。')).toBeInTheDocument()
    unmount()

    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify({ ...report, uninvoicedCount: 3, uninvoicedTotal: 1 }), { headers: { 'Content-Type': 'application/json' } }))))
    renderPage('/money/report?month=2026-11')
    expect(await screen.findByRole('heading', { name: '2026 年 11 月 收支月報' })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: '還沒開發票' })).toBeNull()
  })

  it('shows client refunds as negative collections', async () => {
    const withRefund: MonthlyReport = {
      ...report,
      refunded: 6000,
      collections: [...report.collections, { milestoneId: 0, refundId: 3, caseId: 1, caseName: '王宅', clientName: '王先生', name: '退還溢收', paidOn: '2026-11-30', paidAmount: -6000, receiptNo: '', advance: false, invoiceNotNeeded: true }],
    }
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify(withRefund), { headers: { 'Content-Type': 'application/json' } }))))
    renderPage('/money/report?month=2026-11')
    const collections = within(await screen.findByLabelText('收款明細'))
    expect(collections.getByText('退給業主（收入減項）')).toBeInTheDocument()
    expect(collections.getByText('-6,000')).toBeInTheDocument()
    expect(within(screen.getByLabelText('月報摘要')).getByText(/已扣業主退款/)).toBeInTheDocument()
  })

  it('breaks out advances from the cash totals', async () => {
    const withAdvances: MonthlyReport = {
      ...report,
      advanceIn: 32000,
      advanceOut: 38000,
      collections: [...report.collections, { paymentId: 2, milestoneId: 9, caseId: 1, caseName: '王宅', clientName: '', name: '代墊款', paidOn: '2026-11-30', paidAmount: 32000, receiptNo: '', advance: true }],
      expenses: [...report.expenses, { expenseId: 4, caseId: 1, caseName: '王宅', spentOn: '2026-11-20', paidOn: '2026-11-20', payee: '全國電子', trade: '', amount: 38000, paid: true, advance: true }],
    }
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify(withAdvances), { headers: { 'Content-Type': 'application/json' } }))))
    renderPage('/money/report?month=2026-11')
    const summary = await screen.findByLabelText('月報摘要')
    expect(within(summary).getByText(/其中代墊款收回/)).toHaveTextContent('NT$ 32,000')
    expect(within(summary).getByText(/其中幫業主代墊/)).toHaveTextContent('NT$ 38,000')
    expect(within(screen.getByLabelText('收款明細')).getByText('代墊款收回')).toBeInTheDocument()
    expect(within(screen.getByLabelText('支出明細')).getByText('代墊（向業主請款）')).toBeInTheDocument()
  })

  it('lists deposits apart from income and expenses', async () => {
    const withDeposits: MonthlyReport = {
      ...report,
      depositsPaid: 30000,
      depositsRefunded: 4200,
      depositMoves: [
        { depositId: 1, caseId: 1, caseName: '王宅', payee: '管委會', on: '2026-11-03', amount: 30000, refund: false, withheld: 0, note: '' },
        { depositId: 2, caseId: 1, caseName: '王宅', payee: '房東', on: '2026-11-20', amount: 4200, refund: true, withheld: 800, note: '' },
      ],
    }
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify(withDeposits), { headers: { 'Content-Type': 'application/json' } }))))
    renderPage('/money/report?month=2026-11')
    const section = await screen.findByRole('region', { name: '押金' })
    expect(within(section).getByRole('heading')).toHaveTextContent('不算收支：付出 NT$ 30,000、退回 NT$ 4,200')
    const rows = within(section).getAllByRole('row').map((row) => row.textContent)
    expect(rows).toEqual(['日期案件・對象金額', '11/3王宅・管委會付出押金-30,000', '11/20王宅・房東退回押金，被扣 NT$ 8004,200'])
  })

  it('opens with the result, then income and spending as bars on one scale', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify({ ...report, unpaid: 0 }), { headers: { 'Content-Type': 'application/json' } }))))
    const { container } = renderPage('/money/report?month=2026-11')
    const summary = await screen.findByLabelText('月報摘要')
    expect(summary).toHaveTextContent(/^本月收到減付出NT\$ 220,000本月收款NT\$ 300,000本月已付支出NT\$ 80,000/)
    expect([...container.querySelectorAll<HTMLElement>('.report-flow__bar')].map(({ style }) => style.width)).toEqual(['100%', '27%'])
    expect(within(summary).getByText('本月發生未付').parentElement).toHaveClass('print-row')
    expect(within(summary).getByText('保留款可請款').parentElement).not.toHaveClass('print-row')
    expect(screen.queryByText('這個月還沒有收支。')).toBeNull()
  })

  it('says once that nothing happened in a quiet month and keeps the full tables for printing', async () => {
    const quiet: MonthlyReport = { ...report, received: 0, spent: 0, net: 0, unpaid: 0, outstanding: 0, overdue: 0, retentionDue: 0, collections: [], expenses: [], unpaidExpenses: [], payees: [], cases: [], receivables: [], retention: [] }
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify(quiet), { headers: { 'Content-Type': 'application/json' } }))))
    renderPage('/money/report?month=2026-11')
    expect(await screen.findByText('這個月還沒有收支。')).toHaveClass('no-print')
    expect(screen.getByLabelText('月報摘要').closest('.print-row')).not.toBeNull()
    expect(screen.getByLabelText('收款明細').closest('.print-row')).not.toBeNull()
  })

  it('omits the deposit section when no deposit moved', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify(report), { headers: { 'Content-Type': 'application/json' } }))))
    renderPage('/money/report?month=2026-11')
    expect(await screen.findByRole('heading', { name: '2026 年 11 月 收支月報' })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: '押金' })).toBeNull()
  })

  it('defaults to the current Taipei month and switches months in the URL', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-30T16:30:00Z'))
    const fetchMock = vi.fn((input: RequestInfo | URL) =>
      Promise.resolve(new Response(JSON.stringify({ ...report, month: String(input).slice(-7) }), { headers: { 'Content-Type': 'application/json' } })),
    )
    vi.stubGlobal('fetch', fetchMock)
    renderPage('/money/report')

    expect(await screen.findByRole('heading', { name: '2026 年 12 月 收支月報' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '下一個月' })).toBeDisabled()
    fireEvent.change(screen.getByLabelText('月份'), { target: { value: '2026-10' } })
    expect(await screen.findByRole('heading', { name: '2026 年 10 月 收支月報' })).toBeInTheDocument()
    expect(screen.getByTestId('location')).toHaveTextContent('/money/report?month=2026-10')
  })

  it('prints the page', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify(report), { headers: { 'Content-Type': 'application/json' } }))))
    const print = vi.fn()
    vi.stubGlobal('print', print)
    renderPage('/money/report?month=2026-11')
    await screen.findByRole('heading', { name: '2026 年 11 月 收支月報' })
    fireEvent.click(screen.getByRole('button', { name: '列印／存 PDF' }))
    expect(print).toHaveBeenCalled()
  })

  it('folds long lists on screen but prints all of them', async () => {
    const expenses = Array.from({ length: 14 }, (_, index) => ({ ...report.expenses[0], expenseId: index + 1 }))
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify({ ...report, expenses }), { headers: { 'Content-Type': 'application/json' } }))))
    renderPage('/money/report?month=2026-11')
    const section = within(await screen.findByRole('region', { name: '支出明細' }))
    expect(section.getAllByRole('row')).toHaveLength(11)
    act(() => void window.dispatchEvent(new Event('beforeprint')))
    expect(section.getAllByRole('row')).toHaveLength(15)
    act(() => void window.dispatchEvent(new Event('afterprint')))
    fireEvent.click(section.getByRole('button', { name: '顯示全部 14 筆' }))
    expect(section.getAllByRole('row')).toHaveLength(15)
  })

  it('shows studio costs apart from the cases, and what is left after them', async () => {
    const costs = { studioCosts: [{ costId: 1, month: '2026-11', on: '2026-11-05', name: '房租', amount: 235000, usualAmount: 235000 }], studioCostTotal: 235000, afterStudioCosts: -15000 }
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify({ ...report, ...costs }), { headers: { 'Content-Type': 'application/json' } }))))
    renderPage('/money/report?month=2026-11')
    const block = await screen.findByRole('region', { name: '工作室開銷' })
    expect(within(block).getByRole('row', { name: /11\/5 房租 235,000/ })).toBeInTheDocument()
    const summary = screen.getByLabelText('月報摘要')
    expect(summary).toHaveTextContent(/^本月收到減付出NT\$ 220,000.*工作室開銷NT\$ 235,000扣掉工作室開銷後-NT\$ 15,000/)
  })
})
