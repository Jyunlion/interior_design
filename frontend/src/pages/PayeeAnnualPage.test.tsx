import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { PayeeAnnual, Studio } from '../api/types.ts'
import PayeeAnnualPage from './PayeeAnnualPage.tsx'

const studio = { name: '小林設計', phone: '0912-345-678', taxId: '12345678', address: '台北市' } as Studio

const payees: PayeeAnnual = {
  year: '2026',
  from: '2026-01-01',
  to: '2026-12-31',
  asOf: '2026-12-19',
  studio,
  largeThreshold: 20010,
  paid: 78019,
  count: 4,
  largeCount: 2,
  advance: 8000,
  payees: [
    {
      key: 'crew:7',
      crewId: 7,
      name: '陳大明',
      aliases: ['陳師傅'],
      trades: ['木作'],
      paid: 70019,
      count: 3,
      largeCount: 2,
      advance: 0,
      expenses: [
        { expenseId: 1, caseId: 1, caseName: '王宅', paidOn: '2026-03-05', payee: '陳師傅', trade: '', note: '木作一期', amount: 20010, advance: false },
        { expenseId: 2, caseId: 2, caseName: '林宅', paidOn: '2026-05-02', payee: '陳大明', trade: '木作', note: '', amount: 20009, advance: false },
        { expenseId: 3, caseId: 2, caseName: '林宅', paidOn: '2026-05-04', payee: '陳大明', trade: '', note: '', amount: 30000, advance: false },
      ],
    },
    {
      key: 'payee:冠軍建材',
      crewId: 0,
      name: '冠軍建材',
      aliases: [],
      trades: ['泥作'],
      paid: 8000,
      count: 1,
      largeCount: 0,
      advance: 8000,
      expenses: [{ expenseId: 4, caseId: 1, caseName: '王宅', paidOn: '2026-06-10', payee: '冠軍建材', trade: '泥作', note: '', amount: 8000, advance: true }],
    },
  ],
}

function CurrentLocation() {
  const location = useLocation()
  return <p data-testid="location">{location.pathname + location.search}</p>
}

function stub(body: (url: string) => PayeeAnnual) {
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
          path="/money/payees"
          element={
            <>
              <PayeeAnnualPage />
              <CurrentLocation />
            </>
          }
        />
      </Routes>
    </MemoryRouter>,
  )
}

describe('PayeeAnnualPage', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('lists payees with totals, the large-payment hint and the accountant note', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-19T04:00:00Z'))
    const fetchMock = stub(() => payees)
    renderPage('/money/payees')

    expect(await screen.findByRole('heading', { name: '2026 年度付款對象彙總' })).toBeInTheDocument()
    expect(String(fetchMock.mock.calls[0][0 as never])).toBe('/api/reports/payees?year=2026')
    expect(screen.getByText('僅供準備扣繳憑單參考，所得類別與扣繳請洽記帳士。')).toBeInTheDocument()

    const totals = within(screen.getByLabelText('全年合計'))
    expect(totals.getByText('NT$ 78,019')).toBeInTheDocument()
    expect(totals.getByText(/單筆超過 2 萬 2 筆/)).toBeInTheDocument()

    const chen = screen.getByRole('button', { name: /陳大明/ })
    expect(chen).toHaveAttribute('aria-expanded', 'false')
    expect(within(chen).getByText('木作・也記作 陳師傅')).toBeInTheDocument()
    expect(within(chen).getByText(/超過 2 萬 ×2/)).toHaveTextContent('單筆超過 2 萬 ×2')
    expect(within(chen).getByText('3 筆')).toBeInTheDocument()
    const supplier = screen.getByRole('button', { name: /冠軍建材/ })
    expect(within(supplier).queryByText(/超過 2 萬/)).not.toBeInTheDocument()
    expect(within(supplier).getByText(/其中代墊/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '下載付款對象 CSV' })).toHaveAttribute('href', '/api/reports/payees.csv?year=2026')
  })

  it('opens one payee at a time to show its expenses', async () => {
    stub(() => payees)
    renderPage('/money/payees?year=2026')
    await screen.findByRole('heading', { name: '2026 年度付款對象彙總' })

    fireEvent.click(screen.getByRole('button', { name: /陳大明/ }))
    const table = within(screen.getByRole('table', { name: '陳大明 的付款明細' }))
    expect(table.getAllByRole('row')).toHaveLength(4)
    expect(table.getByText('木作一期')).toBeInTheDocument()
    expect(table.getByText('陳師傅')).toBeInTheDocument()
    expect(table.getByText('20,010')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '看師傅資料' })).toHaveAttribute('href', '/crews/7')

    fireEvent.click(screen.getByRole('button', { name: /冠軍建材/ }))
    expect(screen.queryByRole('table', { name: '陳大明 的付款明細' })).not.toBeInTheDocument()
    const supplier = within(screen.getByRole('table', { name: '冠軍建材 的付款明細' }))
    expect(supplier.getByText('幫業主代墊')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: '看師傅資料' })).not.toBeInTheDocument()
  })

  it('names two trades in the row, and all of them once opened or printed', async () => {
    const [chen, supplier] = payees.payees
    const trades = ['拆除', '泥作', '木作', '油漆']
    const expenses = trades.map((trade, index) => ({ ...chen.expenses[1], expenseId: 10 + index, trade, amount: 1000 * (index + 1) }))
    stub(() => ({ ...payees, payees: [{ ...chen, aliases: [], trades, expenses }, supplier] }))
    renderPage('/money/payees?year=2026')
    const row = await screen.findByRole('button', { name: /陳大明/ })
    expect(within(row).getByText('油漆、木作 等 4 種')).toBeInTheDocument()
    fireEvent(window, new Event('beforeprint'))
    expect(within(row).getByText('油漆、木作、泥作、拆除')).toBeInTheDocument()
    fireEvent(window, new Event('afterprint'))
    expect(within(row).getByText('油漆、木作 等 4 種')).toBeInTheDocument()
    fireEvent.click(row)
    expect(within(row).getByText('油漆、木作、泥作、拆除')).toBeInTheDocument()
  })

  it('switches year through the address and shows the empty state', async () => {
    const empty: PayeeAnnual = { ...payees, year: '2025', from: '2025-01-01', to: '2025-12-31', asOf: '2025-12-31', paid: 0, count: 0, largeCount: 0, advance: 0, payees: [] }
    const fetchMock = stub((url) => (url.endsWith('2025') ? empty : payees))
    renderPage('/money/payees?year=2026')
    await screen.findByRole('heading', { name: '2026 年度付款對象彙總' })
    fireEvent.change(screen.getByLabelText('年度'), { target: { value: '2025' } })

    expect(await screen.findByRole('heading', { name: '2025 年度付款對象彙總' })).toBeInTheDocument()
    expect(screen.getByTestId('location')).toHaveTextContent('/money/payees?year=2025')
    expect(String(fetchMock.mock.calls.at(-1)?.[0 as never])).toBe('/api/reports/payees?year=2025')
    expect(screen.getByText('這一年沒有已付支出。')).toBeInTheDocument()
  })

  it('shows which labor receipts are missing or not signed yet, and marks one as returned in place', async () => {
    const [crew, supplier] = payees.payees
    const marks = [{ id: 9, returned: false }, { id: 0, returned: false }, { id: 0, returned: false }]
    const fetchMock = stub(() => ({ ...payees, payees: [{ ...crew, expenses: crew.expenses.map((expense, index) => ({ ...expense, laborReceipt: marks[index] })) }, supplier] }))
    renderPage('/money/payees?year=2026&payee=crew:7')
    expect(await screen.findByText('1 張勞報單還沒簽回')).toBeInTheDocument()
    const list = within(screen.getByRole('region', { name: '陳大明 的勞務報酬單' }))
    expect(list.getAllByRole('link', { name: /^開勞務報酬單/ }).map((link) => link.getAttribute('href'))).toEqual(['/money/labor-receipts/new?expense=2', '/money/labor-receipts/new?expense=3'])
    fireEvent.click(list.getByRole('button', { name: /^簽回了/ }))
    await vi.waitFor(() => expect(fetchMock.mock.calls.map(([url]) => String(url))).toEqual(['/api/reports/payees?year=2026', '/api/labor-receipts/9/returned', '/api/reports/payees?year=2026']))
    fireEvent.click(screen.getByRole('button', { name: /^冠軍建材/ }))
    expect(screen.queryByRole('region', { name: /勞務報酬單$/ })).toBeNull()
  })
})
