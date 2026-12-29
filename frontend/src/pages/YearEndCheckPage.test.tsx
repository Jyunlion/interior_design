import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { YearEndCheck, YearEndExpense } from '../api/types.ts'
import YearEndCheckPage from './YearEndCheckPage.tsx'

const emptyList = { count: 0, amount: 0, items: [] }

function expense(id: number, payee: string, amount: number): YearEndExpense {
  return { expenseId: id, caseId: 2, caseName: '林宅', spentOn: '2026-04-02', payee, trade: '泥作', amount }
}

const busy: YearEndCheck = {
  year: '2026',
  from: '2026-01-01',
  to: '2026-12-31',
  asOf: '2026-12-19',
  issuesInvoices: true,
  hasTaxId: true,
  uninvoiced: { count: 1, amount: 40000, items: [{ paymentId: 9, caseId: 1, caseName: '王宅', name: '第四期', paidOn: '2026-11-30', amount: 40000 }] },
  unpaidRequests: { count: 1, amount: 5000, items: [{ milestoneId: 5, caseId: 1, caseName: '王宅', name: '尾款', requestedOn: '2026-06-01', daysOverdue: 190, amount: 5000 }] },
  missingReceipts: { count: 12, amount: 12000, items: Array.from({ length: 12 }, (_, i) => expense(i + 1, `廠商${i + 1}`, 1000)) },
  missingInputInvoices: emptyList,
  unlistedPayees: { count: 1, amount: 25010, items: [{ payee: '王小華', count: 2, paid: 25010, largeCount: 1 }] },
  periods: [
    { period: '2026-01', from: '2026-01-01', to: '2026-02-28', salesCount: 1, salesAmount: 21000, salesTax: 1000, refundCount: 1, refundAmount: 2100, refundTax: 100, inputCount: 1, inputTax: 500, estimatedTax: 400, uninvoicedCount: 0, uninvoicedAmount: 0 },
    { period: '2026-11', from: '2026-11-01', to: '2026-12-31', salesCount: 0, salesAmount: 0, salesTax: 0, refundCount: 0, refundAmount: 0, refundTax: 0, inputCount: 0, inputTax: 0, estimatedTax: 0, uninvoicedCount: 1, uninvoicedAmount: 40000 },
  ],
}

const clear: YearEndCheck = {
  ...busy,
  issuesInvoices: false,
  hasTaxId: false,
  uninvoiced: { count: 3, amount: 3000, items: [] },
  unpaidRequests: emptyList,
  missingReceipts: emptyList,
  missingInputInvoices: emptyList,
  unlistedPayees: emptyList,
}

function CurrentLocation() {
  const location = useLocation()
  return <p data-testid="location">{location.pathname + location.search}</p>
}

function stub(body: YearEndCheck) {
  const fetchMock = vi.fn(() => Promise.resolve(new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } })))
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function renderPage(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route
          path="/money/year-end"
          element={
            <>
              <YearEndCheckPage />
              <CurrentLocation />
            </>
          }
        />
      </Routes>
    </MemoryRouter>,
  )
}

describe('YearEndCheckPage', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('defaults to last year in January and lists each gap with a link to fix it', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2027-01-10T04:00:00Z'))
    const fetchMock = stub(busy)
    renderPage('/money/year-end')
    expect(String((fetchMock.mock.calls[0] as unknown[])[0])).toBe('/api/reports/year-end?year=2026')

    expect(await screen.findByRole('heading', { name: '2026 年底結帳檢查' })).toBeInTheDocument()
    const uninvoiced = within(screen.getByRole('region', { name: '收款未開發票' }))
    expect(uninvoiced.getByText('收款未開發票').closest('summary')).toHaveTextContent('收款未開發票1 筆NT$ 40,000')
    expect(uninvoiced.getByRole('link', { name: /王宅・第四期/ })).toHaveAttribute('href', '/cases/1?tab=payments')
    expect(uninvoiced.getByRole('link', { name: '到收支頁填發票號碼' })).toHaveAttribute('href', '/money#uninvoiced')

    const requests = within(screen.getByRole('region', { name: '已請款未收' }))
    expect(requests.getByText(/逾期 190 天/)).toBeInTheDocument()

    const receipts = within(screen.getByRole('region', { name: '支出沒附收據照片' }))
    expect(receipts.getAllByRole('link')).toHaveLength(10)
    expect(receipts.getAllByRole('link')[0]).toHaveAttribute('href', '/cases/2?tab=expenses')
    fireEvent.click(receipts.getByRole('button', { name: '顯示全部 12 筆' }))
    expect(receipts.getAllByRole('link')).toHaveLength(12)

    expect(within(screen.getByRole('region', { name: '支出沒分到案件' })).getByText('都齊了')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: '支出沒填進項發票號碼' })).getByText('都齊了')).toBeInTheDocument()

    const payees = within(screen.getByRole('region', { name: '付款對象不在師傅通訊錄' }))
    expect(payees.getByRole('link', { name: /王小華/ })).toHaveAttribute('href', '/crews')
    expect(payees.getByText('2 筆・單筆超過 2 萬 ×1')).toBeInTheDocument()
    expect(payees.getByRole('link', { name: '看付款對象年度彙總' })).toHaveAttribute('href', '/money/payees?year=2026')

    const periods = within(screen.getByRole('region', { name: '營業稅各期' }))
    expect(periods.getByRole('link', { name: '1–2 月' })).toHaveAttribute('href', '/money/tax?period=2026-01')
    expect(periods.getByText('未開發票 1 筆')).toBeInTheDocument()
    expect(periods.getByText('折讓 1 筆・NT$ 2,100')).toBeInTheDocument()
    expect(periods.getByText('NT$ 900')).toBeInTheDocument()
    expect(screen.queryByText('今年的帳都齊了')).not.toBeInTheDocument()
  })

  it('opens as an overview, unfinished checks first, and unfolds the one that is tapped', async () => {
    stub(busy)
    renderPage('/money/year-end?year=2026')
    expect(await screen.findByText('還有 4 項要補')).toBeInTheDocument()
    const titles = screen.getAllByRole('listitem').map((item) => within(item).queryByRole('heading')?.textContent).filter(Boolean)
    expect(titles).toEqual(['收款未開發票', '已請款未收', '支出沒附收據照片', '付款對象不在師傅通訊錄', '溢收還沒退給業主', '支出沒分到案件', '支出沒填進項發票號碼'])
    const record = screen.getByRole('link', { name: /王宅・尾款/ })
    expect(record).not.toBeVisible()
    const summary = screen.getByText('已請款未收').closest('summary') as HTMLElement
    fireEvent.click(summary)
    expect(record).toBeVisible()
    expect(screen.getByTestId('location')).toHaveTextContent('year=2026&open=unpaid')
    expect(screen.getByRole('link', { name: '到收支頁填發票號碼' })).not.toBeVisible()
    fireEvent.click(summary)
    expect(record).not.toBeVisible()
  })

  it('comes back from a record with the same check open', async () => {
    stub(busy)
    renderPage('/money/year-end?year=2026&open=unpaid')
    expect(await screen.findByRole('link', { name: /王宅・尾款/ })).toBeVisible()
  })

  it('prints every record of every check, then folds again', async () => {
    stub(busy)
    renderPage('/money/year-end?year=2026')
    const receipts = within(await screen.findByRole('region', { name: '支出沒附收據照片' }))
    act(() => void window.dispatchEvent(new Event('beforeprint')))
    expect(receipts.getAllByRole('link')).toHaveLength(12)
    receipts.getAllByRole('link').forEach((link) => expect(link).toBeVisible())
    expect(receipts.queryByRole('button')).not.toBeInTheDocument()
    act(() => void window.dispatchEvent(new Event('afterprint')))
    expect(receipts.getAllByRole('link')).toHaveLength(10)
    expect(receipts.getAllByRole('link')[0]).not.toBeVisible()
  })

  it('hides invoice sections when the studio does not issue invoices and says all clear', async () => {
    stub(clear)
    renderPage('/money/year-end?year=2026')
    expect(await screen.findByText('今年的帳都齊了')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: '收款未開發票' })).not.toBeInTheDocument()
    expect(screen.queryByRole('region', { name: '支出沒填進項發票號碼' })).not.toBeInTheDocument()
    expect(screen.queryByRole('region', { name: '營業稅各期' })).not.toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: '已請款未收' })).getByText('都齊了')).toBeInTheDocument()
  })

  it('lists unrefunded overpayments as a gap and refunds made this year', async () => {
    stub({
      ...clear,
      issuesInvoices: true,
      uninvoiced: emptyList,
      openOverpayments: { count: 1, amount: 6000, items: [{ caseId: 4, caseName: '陳宅', amount: 6000 }] },
      refunds: { count: 1, amount: 4000, items: [{ refundId: 2, caseId: 4, caseName: '陳宅', refundedOn: '2026-12-10', method: 'transfer', amount: 4000 }] },
    })
    renderPage('/money/year-end?year=2026')
    const open = within(await screen.findByRole('region', { name: '溢收還沒退給業主' }))
    expect(open.getByRole('heading').closest('summary')).toHaveTextContent('1 筆NT$ 6,000')
    expect(open.getByRole('link', { name: /陳宅/ })).toHaveAttribute('href', '/cases/4/settlement')
    expect(screen.queryByText('今年的帳都齊了')).not.toBeInTheDocument()
    const refunds = within(screen.getByRole('region', { name: '今年退給業主的款項' }))
    expect(refunds.getByText('陳宅・退還溢收')).toBeInTheDocument()
    expect(refunds.getByText(/折讓證明單/)).toBeInTheDocument()
  })

  it('lists labor receipts that did not come back signed, only once some were made', async () => {
    const waiting = { receiptId: 9, payee: '陳大明', paidOn: '2026-11-25', count: 2, amount: 36000 }
    stub({ ...clear, laborReceiptsMade: 3, unsignedLaborReceipts: { count: 1, amount: 36000, items: [waiting] } })
    const { unmount } = renderPage('/money/year-end?year=2026')
    const section = within(await screen.findByRole('region', { name: '勞務報酬單還沒簽回' }))
    expect(section.getByRole('link', { name: /陳大明2026\/11\/25 付款・2 筆/ })).toHaveAttribute('href', '/money/labor-receipts/9')
    expect(screen.queryByText('今年的帳都齊了')).not.toBeInTheDocument()
    unmount()
    stub({ ...clear, laborReceiptsMade: 0, unsignedLaborReceipts: emptyList })
    renderPage('/money/year-end?year=2026')
    expect(await screen.findByText('今年的帳都齊了')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: '勞務報酬單還沒簽回' })).not.toBeInTheDocument()
  })

  it('switches the year through the address', async () => {
    const fetchMock = stub(busy)
    renderPage('/money/year-end?year=2026')
    await screen.findByRole('heading', { name: '2026 年底結帳檢查' })
    fireEvent.change(screen.getByLabelText('年度'), { target: { value: '2025' } })
    expect(screen.getByTestId('location')).toHaveTextContent('/money/year-end?year=2025')
    expect(String((fetchMock.mock.calls.at(-1) as unknown[])[0])).toBe('/api/reports/year-end?year=2025')
  })
})
