import { fireEvent, render, screen, within } from '@testing-library/react'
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

async function openAdjust() {
  fireEvent.click(await screen.findByRole('button', { name: '項目清單的其他動作' }))
  fireEvent.click(screen.getByRole('menuitem', { name: '依工種調價' }))
  await screen.findByRole('region', { name: '依工種調價' })
}

describe('QuotePriceAdjust', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  it('adjusts the chosen trade in the unsaved draft and undoes it', async () => {
    renderQuote(draft)
    await openAdjust()
    const panel = screen.getByRole('region', { name: '依工種調價' })
    fireEvent.click(within(panel).getByRole('button', { name: '木作' }))
    fireEvent.change(within(panel).getByLabelText(/調整幅度/), { target: { value: '5' } })
    expect(within(panel).getByRole('status').textContent).toBe('1 項會調整')
    expect(within(panel).getByText(/3,800 → NT\$ 3,990/)).toBeTruthy()
    fireEvent.click(within(panel).getByRole('button', { name: '套用到草稿（1 項）' }))

    expect(screen.getByText(/已調整 1 項/)).toBeTruthy()
    expect(screen.getByText(/NT\$ 3,990/)).toBeTruthy()
    expect((screen.getByRole('button', { name: '儲存' }) as HTMLButtonElement).disabled).toBe(false)
    expect(vi.mocked(fetch).mock.calls.some(([, init]) => init?.method === 'PUT')).toBe(false)

    fireEvent.click(screen.getByRole('button', { name: '復原' }))
    expect(screen.queryByText(/已調整 1 項/)).toBeNull()
    expect(screen.queryByText(/NT\$ 3,990/)).toBeNull()
  })

  it('warns when a fixed cut takes a price below zero', async () => {
    renderQuote(draft)
    await openAdjust()
    const panel = screen.getByRole('region', { name: '依工種調價' })
    fireEvent.click(within(panel).getByRole('button', { name: '固定金額' }))
    fireEvent.change(within(panel).getByLabelText(/每項加減/), { target: { value: '-500' } })
    expect(within(panel).getByText(/1 項調降後低於 0 元/)).toBeTruthy()
    fireEvent.click(within(panel).getByRole('button', { name: '套用到草稿（2 項）' }))
    expect(screen.getByText(/其中 1 項變成 0 元/)).toBeTruthy()
  })

  it('lowers prices with digits only, as typed on the iPhone number pad', async () => {
    renderQuote(draft)
    await openAdjust()
    const panel = screen.getByRole('region', { name: '依工種調價' })
    fireEvent.click(within(panel).getByRole('button', { name: '木作' }))
    fireEvent.click(within(panel).getByRole('button', { name: '調低' }))
    fireEvent.change(within(panel).getByLabelText(/調整幅度/), { target: { value: '10' } })
    expect(within(panel).getByText(/3,800 → NT\$ 3,420/)).toBeTruthy()
  })

  it('is not offered on a confirmed quote', async () => {
    renderQuote({ ...draft, status: 'confirmed', confirmedBy: '王先生', confirmedAt: '2026-12-11T02:00:00Z' })
    expect(await screen.findByText(/王先生 於/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: '項目清單的其他動作' })).toBeNull()
  })
})
