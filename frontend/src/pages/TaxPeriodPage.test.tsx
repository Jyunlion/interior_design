import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { TaxPeriodReport } from '../api/types.ts'
import TaxPeriodPage from './TaxPeriodPage.tsx'

const report: TaxPeriodReport = {
  period: '2026-09',
  from: '2026-09-01',
  to: '2026-10-31',
  issuesInvoices: true,
  invoiced: [
    { paymentId: 1, caseId: 1, caseName: '王宅', name: '第 1 期', kind: 'construction', paidOn: '2026-09-05', receiptNo: 'AB-12345678', amount: 105000, net: 100000, tax: 5000 },
    { paymentId: 2, caseId: 2, caseName: '林宅', name: '代墊燈具', kind: 'advance', paidOn: '2026-10-31', receiptNo: 'AB-12345679', amount: 100000, net: 95238, tax: 4762 },
  ],
  totals: { count: 2, amount: 205000, net: 195238, tax: 9762 },
  uninvoicedCount: 1,
  uninvoicedTotal: 30000,
  refunds: [],
  refundTotals: { count: 0, amount: 0, net: 0, tax: 0 },
  outputTotals: { count: 2, amount: 205000, net: 195238, tax: 9762 },
  inputs: [
    { expenseId: 9, caseId: 1, caseName: '王宅', spentOn: '2026-09-10', payee: '冠軍建材', invoiceNo: 'CD-11111111', advance: false, amount: 105000, net: 100000, tax: 5000 },
    { expenseId: 10, caseId: 2, caseName: '林宅', spentOn: '2026-10-02', payee: '燈具行', invoiceNo: 'CD-22222222', advance: true, amount: 21000, net: 20000, tax: 1000 },
  ],
  inputTotals: { count: 2, amount: 126000, net: 120000, tax: 6000 },
  estimatedTax: 3762,
}

function CurrentLocation() {
  const location = useLocation()
  return <p data-testid="location">{location.pathname + location.search}</p>
}

function stub(body: (url: string) => TaxPeriodReport) {
  const fetchMock = vi.fn((input: RequestInfo | URL) =>
    Promise.resolve(new Response(JSON.stringify(body(String(input))), { headers: { 'Content-Type': 'application/json' } })),
  )
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function renderPage(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route
          path="/money/tax"
          element={
            <>
              <TaxPeriodPage />
              <CurrentLocation />
            </>
          }
        />
      </Routes>
    </MemoryRouter>,
  )
}

describe('TaxPeriodPage', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('defaults to the last completed period and lists invoiced payments with net and tax', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-19T04:00:00Z'))
    const fetchMock = stub(() => report)
    renderPage('/money/tax')

    expect(await screen.findByRole('heading', { name: '2026 年 9–10 月 營業稅期別' })).toBeInTheDocument()
    expect(String(fetchMock.mock.calls[0][0 as never])).toBe('/api/reports/tax-period?period=2026-09')
    expect(screen.getByLabelText('申報期別')).toHaveValue('2026-09')
    expect(screen.getByRole('option', { name: '2026 年 11–12 月' })).toBeInTheDocument()
    expect(screen.getByText('僅供申報參考，以實際開立發票為準。')).toBeInTheDocument()

    const totals = within(screen.getByLabelText('本期合計'))
    expect(totals.getByText('NT$ 195,238')).toBeInTheDocument()
    expect(totals.getByText('NT$ 9,762')).toBeInTheDocument()
    expect(totals.getByText('NT$ 205,000')).toBeInTheDocument()

    const invoiced = within(screen.getByRole('region', { name: '已開發票收款' }))
    expect(invoiced.getByText('AB-12345678')).toBeInTheDocument()
    expect(invoiced.getByText('代墊燈具（代墊款）')).toBeInTheDocument()
    expect(invoiced.getByText('95,238')).toBeInTheDocument()
    expect(invoiced.getByText('合計 2 筆')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '下載本期 CSV' })).toHaveAttribute('href', '/api/reports/tax-period.csv?period=2026-09')

    const inputs = within(screen.getByRole('region', { name: '進項發票' }))
    expect(inputs.getByText('CD-11111111')).toBeInTheDocument()
    expect(inputs.getByText('燈具行（代墊）')).toBeInTheDocument()
    expect(inputs.getByText('合計 2 筆')).toBeInTheDocument()
    expect(inputs.getByText('6,000')).toBeInTheDocument()

    const estimate = within(screen.getByLabelText('估計應納稅額'))
    expect(estimate.getByText('估計應納')).toBeInTheDocument()
    expect(estimate.getByText('NT$ 3,762')).toBeInTheDocument()

    const uninvoiced = within(screen.getByRole('region', { name: '這一期還沒開發票' }))
    expect(uninvoiced.getByText(/還有 1 筆沒開發票，共/)).toBeInTheDocument()
    expect(uninvoiced.getByRole('link', { name: '去填發票號碼' })).toHaveAttribute('href', '/money#uninvoiced')
    expect(screen.queryByRole('region', { name: '銷貨退回及折讓' })).not.toBeInTheDocument()
  })

  it('puts the estimated tax before every other number and folds the formulas', async () => {
    stub(() => report)
    renderPage('/money/tax?period=2026-09')
    await screen.findByRole('heading', { name: '2026 年 9–10 月 營業稅期別' })
    expect(document.querySelector('.report .money')).toHaveTextContent('NT$ 3,762')
    expect(screen.getByText('稅額怎麼算的').closest('details')).toHaveTextContent('未稅 = 含稅 ÷ 1.05')
    expect(screen.getByText('稅額怎麼算的').closest('details')).not.toHaveAttribute('open')
  })

  it('subtracts refunds from output sales and reminds to issue allowance slips', async () => {
    stub(() => ({
      ...report,
      refunds: [{ refundId: 7, caseId: 1, caseName: '王宅', refundedOn: '2026-10-20', amount: 7000, net: 6667, tax: 333, creditNoteNo: '', originalInvoiceNo: '' }],
      refundTotals: { count: 1, amount: 7000, net: 6667, tax: 333 },
      outputTotals: { count: 2, amount: 198000, net: 188571, tax: 9429 },
      estimatedTax: 3429,
    }))
    renderPage('/money/tax?period=2026-09')

    const refunds = within(await screen.findByRole('region', { name: '銷貨退回及折讓' }))
    expect(refunds.getByText(/10\/20 王宅/)).toBeInTheDocument()
    expect(refunds.getByText('記得開立折讓證明單')).toBeInTheDocument()
    expect(refunds.getAllByText('6,667')).toHaveLength(2)
    expect(refunds.getByText('合計 1 筆')).toBeInTheDocument()

    const totals = within(screen.getByLabelText('本期合計'))
    expect(totals.getByText('NT$ 188,571')).toBeInTheDocument()
    expect(totals.getByText('NT$ 9,429')).toBeInTheDocument()
    expect(totals.getByText('NT$ 198,000')).toBeInTheDocument()
    expect(totals.getByText('-NT$ 7,000')).toBeInTheDocument()

    const estimate = within(screen.getByLabelText('估計應納稅額'))
    expect(estimate.getByText('NT$ 9,429')).toBeInTheDocument()
    expect(estimate.getByText('NT$ 3,429')).toBeInTheDocument()
  })

  it('shows the credit note and original invoice instead of the reminder', async () => {
    stub(() => ({
      ...report,
      refunds: [{ refundId: 7, caseId: 1, caseName: '王宅', refundedOn: '2026-10-20', amount: 7000, net: 6667, tax: 333, creditNoteNo: 'ZG-0001', originalInvoiceNo: 'AB-12345678' }],
      refundTotals: { count: 1, amount: 7000, net: 6667, tax: 333 },
    }))
    renderPage('/money/tax?period=2026-09')

    const refunds = within(await screen.findByRole('region', { name: '銷貨退回及折讓' }))
    expect(refunds.getByText('折讓證明單號 ZG-0001')).toBeInTheDocument()
    expect(refunds.getByText('原發票 AB-12345678')).toBeInTheDocument()
    expect(refunds.queryByText('記得開立折讓證明單')).not.toBeInTheDocument()
  })

  it('says that the current period is still running', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-10-19T04:00:00Z'))
    stub(() => report)
    renderPage('/money/tax?period=2026-09')
    expect(await screen.findByText(/・進行中$/)).toBeInTheDocument()
  })

  it('switches period through the address', async () => {
    const fetchMock = stub((url) => (url.endsWith('2026-07') ? { ...report, period: '2026-07', from: '2026-07-01', to: '2026-08-31', invoiced: [], totals: { count: 0, amount: 0, net: 0, tax: 0 }, uninvoicedCount: 0, uninvoicedTotal: 0, outputTotals: { count: 0, amount: 0, net: 0, tax: 0 }, inputs: [], inputTotals: { count: 0, amount: 0, net: 0, tax: 0 }, estimatedTax: -500 } : report))
    renderPage('/money/tax?period=2026-09')
    await screen.findByRole('heading', { name: '2026 年 9–10 月 營業稅期別' })
    fireEvent.change(screen.getByLabelText('申報期別'), { target: { value: '2026-07' } })

    expect(await screen.findByRole('heading', { name: '2026 年 7–8 月 營業稅期別' })).toBeInTheDocument()
    expect(screen.getByTestId('location')).toHaveTextContent('/money/tax?period=2026-07')
    expect(String(fetchMock.mock.calls.at(-1)?.[0 as never])).toBe('/api/reports/tax-period?period=2026-07')
    expect(screen.getByText('這一期沒有填了發票號碼的收款。')).toBeInTheDocument()
    expect(screen.getByText('這一期的收款都開好發票了。')).toBeInTheDocument()
    expect(screen.getByText('這一期沒有填了進項發票號碼的支出。')).toBeInTheDocument()
    const estimate = within(screen.getByLabelText('估計應納稅額'))
    expect(estimate.getByText('估計留抵')).toBeInTheDocument()
    expect(estimate.getByText('NT$ 500')).toBeInTheDocument()
  })

  it('hides the report when the studio does not issue invoices', async () => {
    stub(() => ({ ...report, issuesInvoices: false }))
    renderPage('/money/tax?period=2026-09')
    expect(await screen.findByText(/勾選「我會開立發票」後/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '報價預設' })).toHaveAttribute('href', '/studio/quote')
    expect(screen.queryByRole('heading', { name: '2026 年 9–10 月 營業稅期別' })).not.toBeInTheDocument()
    expect(screen.queryByLabelText('申報期別')).not.toBeInTheDocument()
  })
})
