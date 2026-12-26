import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Quote, Selection } from '../../api/types.ts'
import SelectionToQuote from './SelectionToQuote.tsx'

const quote = {
  id: 4, caseId: 7, version: 1, status: 'draft', subtotal: 40_000, discount: 0, taxRate: 5, tax: 2000, total: 42_000, terms: '', exclusions: [],
  items: [{ trade: '木作', space: '客廳', name: '超耐磨地板', unit: '坪', quantityMilli: 10_000, unitPrice: 4000, brandModel: '超耐磨', note: '', amount: 40_000 }],
} as unknown as Quote
const selection = { id: 9, caseId: 7, location: '客廳', item: '地板', spec: '海島型', trade: '木作', priceDelta: 12_000, status: 'confirmed' } as Selection

function show(quotes: Quote[]) {
  const calls: { method: string; path: string; body?: { items: unknown[] } }[] = []
  let reads = 0
  vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const method = init?.method ?? 'GET'
    const path = String(input).replace('/api', '')
    if (method !== 'GET') {
      calls.push({ method, path, body: init?.body ? JSON.parse(String(init.body)) : undefined })
    }
    const body = path.endsWith('/next-version') ? { ...quote, id: 5, version: 2 } : quotes[Math.min(reads, quotes.length - 1)]
    reads += method === 'GET' ? 1 : 0
    return Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }))
  }))
  const placed = vi.fn()
  render(<SelectionToQuote quoteId={4} inQuote={{ state: 'open', pick: { selection, target: 12_000, replaced: [] } }} run={async (action) => { await action(); return true }} onPlaced={placed} />, { wrapper: MemoryRouter })
  return { calls, placed }
}

describe('SelectionToQuote', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  it('shows the row and the taxed total before and after, then writes the draft', async () => {
    const { calls, placed } = show([quote])
    const plain = async () => ((await screen.findByLabelText('報價會這樣改')).textContent ?? '').replaceAll('\u00a0', ' ')
    expect(await plain()).toContain('NT$ 40,000→改成NT$ 52,000')
    expect(await plain()).toContain('報價總計（含稅）NT$ 42,000→改成NT$ 54,600')
    fireEvent.click(screen.getByLabelText('另外加一行價差'))
    expect(await plain()).toContain('客廳・地板 選材價差')
    fireEvent.click(screen.getByRole('button', { name: '放進報價草稿' }))
    await waitFor(() => expect(placed).toHaveBeenCalled())
    expect(calls).toMatchObject([{ method: 'PUT', path: '/quotes/4', body: { items: [{ unitPrice: 4000 }, { unitPrice: 12_000, selectionId: 9, selectionDelta: 12_000 }] } }])
  })

  it('makes the next version of a sent quote', async () => {
    const { calls, placed } = show([{ ...quote, status: 'sent' }])
    fireEvent.click(await screen.findByRole('button', { name: '放進第 2 版報價' }))
    await waitFor(() => expect(placed).toHaveBeenCalled())
    expect(calls).toMatchObject([{ path: '/quotes/4/next-version' }, { path: '/quotes/5', body: { items: [{ unitPrice: 5200, brandModel: '海島型' }] } }])
  })

  it('shows the changes again when the quote was edited meanwhile', async () => {
    const { calls } = show([quote, { ...quote, terms: '改過' }])
    fireEvent.click(await screen.findByRole('button', { name: '放進報價草稿' }))
    expect(await screen.findByText('報價剛改過，請再看一次要改的地方。')).toBeInTheDocument()
    expect(calls).toEqual([])
  })
})
