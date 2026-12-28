import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Quote } from '../api/types.ts'
import QuotePage from '../pages/QuotePage.tsx'

const draft: Quote = {
  id: 4,
  caseId: 7,
  version: 1,
  status: 'draft',
  subtotal: 0,
  discount: 0,
  total: 0,
  items: [
    { trade: '木作', name: '天花板', unit: '坪', quantityMilli: 10000, unitPrice: 0, unitCost: 3000, brandModel: '', note: '', amount: 0 },
    { trade: '油漆', name: '乳膠漆', unit: '坪', quantityMilli: 10000, unitPrice: 300, unitCost: 200, brandModel: '', note: '', amount: 3000 },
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

function renderQuote(current: Quote) {
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL) => {
      const body = String(input).includes('/quotes/') ? current : { id: 7, name: '王宅', clientName: '王先生', areaPing: 0 }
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

describe('QuoteCostMarkup', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  it('sets the price of the picked items from their cost, with a preview and undo', async () => {
    renderQuote(draft)
    fireEvent.click(await screen.findByRole('button', { name: '項目清單的其他動作' }))
    fireEvent.click(screen.getByRole('menuitem', { name: '用成本定單價' }))
    const panel = within(screen.getByRole('region', { name: '用成本定單價' }))
    expect(panel.getByRole('checkbox', { name: /天花板/ })).toBeChecked()
    expect(panel.getByRole('checkbox', { name: /乳膠漆/ })).not.toBeChecked()
    expect(panel.getByRole('button', { name: '定單價' })).toBeDisabled()
    fireEvent.change(panel.getByLabelText(/成本往上加/), { target: { value: '25' } })
    expect(panel.getByText(/毛利約 20%/)).toBeVisible()
    expect(panel.getByRole('checkbox', { name: /天花板/ }).closest('label')).toHaveTextContent(/成本 NT\$.3,000，單價 NT\$.3,750/)
    fireEvent.click(panel.getByRole('button', { name: '全部勾' }))
    expect(panel.getByRole('checkbox', { name: /乳膠漆/ }).closest('label')).toHaveTextContent(/NT\$.300 → 單價 NT\$.250/)
    fireEvent.click(panel.getByRole('button', { name: '定 2 項的單價' }))

    expect(screen.getByText(/2 項的單價改成成本加 25%/)).toBeVisible()
    expect(screen.getByRole('button', { name: '儲存' })).toBeEnabled()
    expect(screen.getAllByText(/3,750/).length).toBeGreaterThan(0)
    fireEvent.click(screen.getByRole('button', { name: '復原' }))
    expect(screen.queryByText(/3,750/)).toBeNull()
  })

  it('is not offered once the quote was sent or confirmed', async () => {
    for (const status of ['sent', 'confirmed'] as const) {
      renderQuote({ ...draft, status })
      await screen.findByRole('heading', { name: '第 1 版報價' })
      expect(screen.queryByRole('button', { name: '項目清單的其他動作' })).toBeNull()
      cleanup()
    }
  })
})
