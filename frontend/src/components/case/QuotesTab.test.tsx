import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Case, QuoteSource } from '../../api/types.ts'
import { saveLocalMeasurements } from '../../lib/localDrafts.ts'
import { blankMeasurement } from '../../lib/measurements.ts'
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
  approvedChangeOrders: 0,
  finalTotal: 0,
  finalItemCount: 0,
}

function CopiedState() {
  return <p>報價編輯頁 {String(useLocation().state ?? '')}</p>
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

describe('QuotesTab', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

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

  it('links to the measurements with the measured floor area', async () => {
    const spaces = [{ name: '客廳', lengthCm: 520, widthCm: 410, heightCm: 0, note: '' }]
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => Promise.resolve(jsonResponse(String(input).endsWith('/measurements') ? spaces : []))),
    )
    render(
      <MemoryRouter>
        <QuotesTab caseData={caseData} />
      </MemoryRouter>,
    )
    expect(await screen.findByText('1 個空間・地坪合計 6.4 坪，報價可帶入數量')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /丈量尺寸/ })).toHaveAttribute('href', '/cases/7/measurements')
    expect(screen.queryByText(/還沒儲存的丈量/)).toBeNull()
  })

  it('says when this phone still holds measurements that were not saved', async () => {
    saveLocalMeasurements(7, [], [{ ...blankMeasurement('客廳'), length: '520', width: '410' }])
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse([]))))
    render(
      <MemoryRouter>
        <QuotesTab caseData={caseData} />
      </MemoryRouter>,
    )
    expect(await screen.findByText('這支手機有還沒儲存的丈量，點進去儲存')).toBeInTheDocument()
  })

  it('creates the first quote by copying a past case', async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/quote-sources')) {
        return Promise.resolve(jsonResponse([source]))
      }
      if (init?.method === 'POST') {
        expect(JSON.parse(String(init.body))).toEqual({ copyFromQuoteId: 3, includeApprovedChanges: false })
        return Promise.resolve(jsonResponse({ id: 9 }, 201))
      }
      return Promise.resolve(jsonResponse([]))
    })
    vi.stubGlobal('fetch', fetchMock)
    render(
      <MemoryRouter initialEntries={['/cases/7']}>
        <Routes>
          <Route path="/cases/7" element={<QuotesTab caseData={caseData} />} />
          <Route path="/quotes/9" element={<CopiedState />} />
        </Routes>
      </MemoryRouter>,
    )

    fireEvent.click(await screen.findByRole('button', { name: '從過去案件複製報價' }))
    fireEvent.click(await screen.findByRole('button', { name: /林小姐 30 坪/ }))
    await waitFor(() => expect(screen.getByText('報價編輯頁')).toBeInTheDocument())
  })

  it('copies the final scope with approved change orders by default', async () => {
    const withChanges = { ...source, approvedChangeOrders: 2, finalTotal: 162000, finalItemCount: 13 }
    const bodies: unknown[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        if (String(input).endsWith('/quote-sources')) {
          return Promise.resolve(jsonResponse([withChanges]))
        }
        if (init?.method === 'POST') {
          bodies.push(JSON.parse(String(init.body)))
          return Promise.resolve(jsonResponse({ id: 9 }, 201))
        }
        return Promise.resolve(jsonResponse([]))
      }),
    )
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
    expect(screen.getByRole('radio', { name: /^含已同意變更單的最終項目/ })).toBeChecked()
    expect(screen.getByText(/已確認報價加上 2 張已同意變更單・13 項/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '換一個案件' }))
    fireEvent.click(screen.getByRole('button', { name: /林小姐 30 坪/ }))
    fireEvent.click(screen.getByRole('radio', { name: /^原始報價/ }))
    fireEvent.click(screen.getByRole('button', { name: '複製成新草稿' }))
    await waitFor(() => expect(screen.getByText('報價編輯頁')).toBeInTheDocument())
    expect(bodies).toEqual([{ copyFromQuoteId: 3, includeApprovedChanges: false }])
  })

  it('sends the final scope option when left as default', async () => {
    const withChanges = { ...source, approvedChangeOrders: 1, finalTotal: 162000, finalItemCount: 13 }
    const bodies: unknown[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        if (String(input).endsWith('/quote-sources')) {
          return Promise.resolve(jsonResponse([withChanges]))
        }
        if (init?.method === 'POST') {
          bodies.push(JSON.parse(String(init.body)))
          return Promise.resolve(jsonResponse({ id: 9 }, 201))
        }
        return Promise.resolve(jsonResponse([]))
      }),
    )
    render(
      <MemoryRouter>
        <QuotesTab caseData={caseData} />
      </MemoryRouter>,
    )

    fireEvent.click(await screen.findByRole('button', { name: '從過去案件複製報價' }))
    fireEvent.click(await screen.findByRole('button', { name: /林小姐 30 坪/ }))
    fireEvent.click(screen.getByRole('button', { name: '複製成新草稿' }))
    await waitFor(() => expect(bodies).toEqual([{ copyFromQuoteId: 3, includeApprovedChanges: true }]))
  })
})
