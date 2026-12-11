import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Case, QuoteSource } from '../../api/types.ts'
import QuotesTab from './QuotesTab.tsx'

const caseData = { id: 7, name: '陳先生 新案' } as Case

const source: QuoteSource = {
  quoteId: 3,
  caseId: 2,
  caseName: '林小姐 30 坪',
  areaPing: 30,
  version: 2,
  status: 'confirmed',
  total: 150000,
  itemCount: 12,
  createdAt: '2026-11-01T00:00:00Z',
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

describe('QuotesTab', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('shows when the client first opened a sent quote', async () => {
    const quotes = [{ id: 4, caseId: 7, version: 1, status: 'sent', total: 50000, confirmedBy: '', confirmedAt: null }]
    const opens = [{ kind: 'quote', targetId: 4, firstOpenedAt: '2026-12-10T06:05:00Z', lastOpenedAt: '2026-12-10T06:05:00Z', openCount: 1 }]
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => Promise.resolve(jsonResponse(String(input).endsWith('/link-opens') ? opens : quotes))),
    )
    render(
      <MemoryRouter>
        <QuotesTab caseData={caseData} />
      </MemoryRouter>,
    )
    expect(await screen.findByText('業主 12/10 14:05 已讀')).toBeInTheDocument()
  })

  it('creates the first quote by copying a past case', async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/quote-sources')) {
        return Promise.resolve(jsonResponse([source]))
      }
      if (init?.method === 'POST') {
        expect(JSON.parse(String(init.body))).toEqual({ copyFromQuoteId: 3 })
        return Promise.resolve(jsonResponse({ id: 9 }, 201))
      }
      return Promise.resolve(jsonResponse([]))
    })
    vi.stubGlobal('fetch', fetchMock)
    render(
      <MemoryRouter initialEntries={['/cases/7']}>
        <Routes>
          <Route path="/cases/7" element={<QuotesTab caseData={caseData} />} />
          <Route path="/quotes/9" element={<p>報價編輯頁</p>} />
        </Routes>
      </MemoryRouter>,
    )

    fireEvent.click(await screen.findByRole('button', { name: '從過去案件複製報價' }))
    fireEvent.click(await screen.findByRole('button', { name: /林小姐 30 坪/ }))
    await waitFor(() => expect(screen.getByText('報價編輯頁')).toBeInTheDocument())
  })
})
