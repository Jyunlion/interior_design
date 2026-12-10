import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Quote } from '../api/types.ts'
import QuotePage from './QuotePage.tsx'

const quote: Quote = {
  id: 4,
  caseId: 7,
  version: 1,
  status: 'draft',
  subtotal: 30000,
  discount: 0,
  total: 30000,
  items: [{ trade: '木作', name: '天花板', unit: '坪', quantityMilli: 10000, unitPrice: 3000, brandModel: '', note: '', amount: 30000 }],
  sentAt: null,
  confirmedAt: null,
  confirmedBy: '',
  shareToken: '',
  createdAt: '2026-12-10T02:00:00Z',
  terms: '未含稅',
  signed: false,
}

function stubServer(current: Quote) {
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL) => {
      const body = String(input).includes('/quotes/') ? current : { id: 7, name: '王宅', clientName: '王先生', areaPing: 30 }
      return Promise.resolve(new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } }))
    }),
  )
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/quotes/4']}>
      <Routes>
        <Route path="/quotes/:quoteId" element={<QuotePage />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('QuotePage unsaved edits', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  it('restores unsaved edits after leaving and drops them on request', async () => {
    stubServer(quote)
    const first = renderPage()
    fireEvent.change(await screen.findByLabelText(/備註與條款/), { target: { value: '未含稅，付款三期' } })
    first.unmount()

    renderPage()
    expect(await screen.findByDisplayValue('未含稅，付款三期')).toBeTruthy()
    expect(screen.getByText(/還沒儲存的修改/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '放棄修改' }))
    expect(screen.getByDisplayValue('未含稅')).toBeTruthy()
    expect(screen.queryByText(/還沒儲存的修改/)).toBeNull()
    expect(localStorage.getItem('quoteDraft:4')).toBeNull()
  })

  it('ignores a local draft once the quote changed on the server', async () => {
    stubServer(quote)
    const first = renderPage()
    fireEvent.change(await screen.findByLabelText(/備註與條款/), { target: { value: '舊手機的修改' } })
    first.unmount()

    stubServer({ ...quote, terms: '另一台裝置改過' })
    renderPage()
    expect(await screen.findByDisplayValue('另一台裝置改過')).toBeTruthy()
    expect(screen.queryByText(/還沒儲存的修改/)).toBeNull()
    await waitFor(() => expect(localStorage.getItem('quoteDraft:4')).toBeNull())
  })
})
