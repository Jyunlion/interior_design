import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Quote } from '../api/types.ts'
import QuotePage from './QuotePage.tsx'

const draft: Quote = {
  id: 4,
  caseId: 7,
  version: 1,
  status: 'draft',
  subtotal: 41000,
  discount: 0,
  total: 41000,
  items: [
    { trade: '木作', name: '天花板', unit: '坪', quantityMilli: 10000, unitPrice: 3800, brandModel: '', note: '', amount: 38000 },
    { trade: '油漆', name: '乳膠漆', unit: '坪', quantityMilli: 10000, unitPrice: 300, brandModel: '', note: '', amount: 3000 },
  ],
  sentAt: null,
  confirmedAt: null,
  confirmedBy: '',
  shareToken: '',
  createdAt: '2026-12-10T02:00:00Z',
  terms: '',
  signed: false,
  validUntil: '',
  expired: false,
}

function renderQuote(budget: number, clientLimit = 0) {
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL) => {
      const body = String(input).includes('/quotes/') ? draft : { id: 7, name: '王宅', clientName: '王先生', areaPing: 0, budget, clientLimit }
      return Promise.resolve(new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } }))
    }),
  )
  render(
    <MemoryRouter initialEntries={['/quotes/4']}>
      <Routes>
        <Route path="/quotes/:quoteId" element={<QuotePage />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('QuotePage budget gap', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  it('updates the gap live as discount and tax change', async () => {
    renderQuote(40000)
    const line = await screen.findByRole('region', { name: /業主預算比較/ })
    expect(line).toHaveAttribute('data-state', 'slightlyOver')
    expect(line).toHaveTextContent('超出 NT$ 1,000（2.5%）')
    expect(screen.getByText('金額最大的 2 個工種')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /試算到預算內/ })).toHaveAttribute('href', expect.stringContaining('/quotes/4/trial'))

    fireEvent.change(screen.getByLabelText(/優惠折讓/), { target: { value: '2000' } })
    expect(screen.getByRole('region', { name: /業主預算比較/ })).toHaveTextContent('還剩 NT$ 1,000')
    expect(screen.getByRole('region', { name: /業主預算比較/ })).toHaveAttribute('data-state', 'within')

    fireEvent.click(screen.getByRole('checkbox', { name: /營業稅/ }))
    const taxed = screen.getByRole('region', { name: /業主預算比較/ })
    expect(taxed).not.toHaveTextContent('40,950')
    expect(screen.getAllByText('NT$ 40,950')).toHaveLength(1)
    expect(taxed).toHaveTextContent('超出 NT$ 950（2.4%）')
  })

  it('says once how far it is over what the client said, unless that is the budget itself', async () => {
    renderQuote(50000, 40000)
    expect(await screen.findByRole('button', { name: /^比業主說的上限多 NT\$\s1,000/ })).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText(/優惠折讓/), { target: { value: '2000' } })
    expect(screen.queryByText(/比業主說的上限多/)).toBeNull()
  })

  it('stays hidden when the case has no budget', async () => {
    renderQuote(0)
    expect(await screen.findByRole('button', { name: '儲存' })).toBeInTheDocument()
    await vi.waitFor(() => expect(vi.mocked(fetch).mock.calls.some(([input]) => String(input).endsWith('/api/cases/7'))).toBe(true))
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(screen.queryByRole('region', { name: /業主預算比較/ })).toBeNull()
  })
})
