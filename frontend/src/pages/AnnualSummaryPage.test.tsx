import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AnnualMonth, AnnualSummary, Studio } from '../api/types.ts'
import AnnualSummaryPage from './AnnualSummaryPage.tsx'

const studio = { name: '小林設計', phone: '0912-345-678', taxId: '12345678', address: '台北市' } as Studio

function months(count: number, filled: Partial<Record<string, Partial<AnnualMonth>>> = {}): AnnualMonth[] {
  return Array.from({ length: count }, (_, i) => {
    const month = `2026-${String(i + 1).padStart(2, '0')}`
    return { month, received: 0, spent: 0, net: 0, advanceIn: 0, advanceOut: 0, ...filled[month] }
  })
}

const summary: AnnualSummary = {
  year: '2026',
  from: '2026-01-01',
  to: '2026-12-31',
  asOf: '2026-12-19',
  studio,
  months: months(12, {
    '2026-03': { received: 300000, spent: 50000, net: 250000 },
    '2026-06': { spent: 80000, net: -80000, advanceOut: 8000 },
  }),
  received: 300000,
  spent: 130000,
  net: 170000,
  advanceIn: 0,
  advanceOut: 8000,
  receivedByMethod: [
    { method: 'transfer', amount: 200000, count: 2 },
    { method: '', amount: 100000, count: 1 },
  ],
  cases: [
    { caseId: 1, caseName: '王宅', contractTotal: 1050000, received: 300000, spent: 50000, net: 250000, accepted: true, costsIncomplete: true },
    { caseId: 2, caseName: '林宅', contractTotal: 0, received: 0, spent: 80000, net: -80000 },
  ],
}

function CurrentLocation() {
  const location = useLocation()
  return <p data-testid="location">{location.pathname + location.search}</p>
}

function stub(body: (url: string) => AnnualSummary) {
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
          path="/money/year"
          element={
            <>
              <AnnualSummaryPage />
              <CurrentLocation />
            </>
          }
        />
      </Routes>
    </MemoryRouter>,
  )
}

describe('AnnualSummaryPage', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('defaults to this year and shows months, totals, methods and cases', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-19T04:00:00Z'))
    const fetchMock = stub(() => summary)
    renderPage('/money/year')

    expect(await screen.findByRole('heading', { name: '2026 年度收支總表' })).toBeInTheDocument()
    expect(String(fetchMock.mock.calls[0][0 as never])).toBe('/api/reports/annual?year=2026')
    expect(screen.getByLabelText('年度')).toHaveValue('2026')
    expect(screen.getByText('小林設計')).toBeInTheDocument()

    const totals = within(screen.getByLabelText('全年合計'))
    expect(totals.getByText('全年收款').parentElement).toHaveTextContent('全年收款NT$ 300,000')
    expect(totals.getByText('NT$ 170,000')).toBeInTheDocument()
    expect(totals.getByText(/其中幫業主代墊/)).toBeInTheDocument()

    const monthTable = within(screen.getByRole('region', { name: '每月收支' }))
    expect(monthTable.getAllByRole('row')).toHaveLength(14)
    const june = monthTable.getByRole('row', { name: /^6 月/ })
    expect(within(june).getByText('-80,000').closest('td')).toHaveClass('text-danger')

    const methods = within(screen.getByRole('region', { name: '收款依付款方式' }))
    expect(methods.getByText('未記錄')).toBeInTheDocument()
    expect(methods.getByText('3')).toBeInTheDocument()

    const cases = within(screen.getByRole('region', { name: '各案本年收支' }))
    expect(cases.getByText('王宅')).toBeInTheDocument()
    expect(cases.getAllByText('1,050,000')).toHaveLength(2)
    expect(cases.getAllByText('支出還沒記齊').map((note) => note.closest('tr')?.textContent)).toEqual([expect.stringContaining('王宅')])
    expect(cases.getByRole('link', { name: '王宅' })).toHaveAttribute('href', '/cases/1/lookback')
    expect(cases.getByRole('link', { name: '林宅' })).toHaveAttribute('href', '/cases/2?tab=expenses#profit')
    expect(totals.getByText('1 案支出還沒記齊')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '下載年度 CSV' })).toHaveAttribute('href', '/api/reports/annual.csv?year=2026')
    expect(screen.getByRole('link', { name: '各師傅與廠商付了多少（扣繳憑單）' })).toHaveAttribute('href', '/money/payees?year=2026')
  })

  it('draws the year month by month and leaves quiet months out of the table on screen only', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify(summary), { headers: { 'Content-Type': 'application/json' } }))))
    renderPage('/money/year?year=2026')
    const chart = within(await screen.findByRole('group', { name: '每月收支長條圖' }))
    expect(chart.getAllByRole('link')).toHaveLength(2)
    expect(chart.getByRole('link', { name: '3 月：已收 NT$ 300,000，支出 NT$ 50,000，看月報' })).toHaveAttribute('href', '/money/report?month=2026-03')
    expect(screen.getByLabelText('全年合計')).toHaveTextContent(/^全年現金毛利NT\$ 170,000/)
    const rows = within(screen.getByRole('region', { name: '每月收支' })).getAllByRole('row').slice(1)
    expect(rows).toHaveLength(13)
    expect(rows.filter((row) => !row.classList.contains('print-row')).map((row) => row.textContent)).toEqual(['3 月300,00050,000250,000', '6 月080,000-80,000', '合計300,000130,000170,000'])
  })

  it('defaults to last year in January', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2027-01-10T04:00:00Z'))
    const fetchMock = stub(() => summary)
    renderPage('/money/year')
    expect(await screen.findByRole('heading', { name: '2026 年度收支總表' })).toBeInTheDocument()
    expect(String(fetchMock.mock.calls[0][0 as never])).toBe('/api/reports/annual?year=2026')
  })

  it('switches year through the address and shows the empty state', async () => {
    const empty: AnnualSummary = { ...summary, year: '2025', from: '2025-01-01', to: '2025-12-31', asOf: '2025-12-31', months: months(12), received: 0, spent: 0, net: 0, advanceOut: 0, receivedByMethod: [], cases: [] }
    const fetchMock = stub((url) => (url.endsWith('2025') ? empty : summary))
    renderPage('/money/year?year=2026')
    await screen.findByRole('heading', { name: '2026 年度收支總表' })
    fireEvent.change(screen.getByLabelText('年度'), { target: { value: '2025' } })

    expect(await screen.findByRole('heading', { name: '2025 年度收支總表' })).toBeInTheDocument()
    expect(screen.getByTestId('location')).toHaveTextContent('/money/year?year=2025')
    expect(String(fetchMock.mock.calls.at(-1)?.[0 as never])).toBe('/api/reports/annual?year=2025')
    expect(screen.getByText('這一年沒有收款或已付支出。')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: '收款依付款方式' })).not.toBeInTheDocument()
  })

  it('prints the page', async () => {
    const print = vi.fn()
    vi.stubGlobal('print', print)
    stub(() => summary)
    renderPage('/money/year?year=2026')
    await screen.findByRole('heading', { name: '2026 年度收支總表' })
    fireEvent.click(screen.getByRole('button', { name: '列印／存 PDF' }))
    expect(print).toHaveBeenCalled()
  })

  it('shows studio costs in their own table only when there are any', async () => {
    const withCosts: AnnualSummary = { ...summary, months: summary.months.map((month) => ({ ...month, studioCosts: 10000, afterStudioCosts: month.net - 10000 })), studioCosts: 120000, afterStudioCosts: 50000 }
    stub((url) => (url.endsWith('2025') ? summary : withCosts))
    renderPage('/money/year?year=2026')
    const block = await screen.findByRole('region', { name: '工作室開銷' })
    expect(within(block).getByRole('row', { name: '3 月 250,000 10,000 240,000' })).toBeInTheDocument()
    expect(within(block).getByRole('row', { name: '合計 170,000 120,000 50,000' })).toBeInTheDocument()
    expect(screen.getByLabelText('全年合計')).toHaveTextContent(/全年工作室開銷NT\$ 120,000扣掉工作室開銷後NT\$ 50,000/)
  })
})
