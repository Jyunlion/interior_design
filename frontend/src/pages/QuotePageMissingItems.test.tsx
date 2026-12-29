import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Quote, TradeLesson } from '../api/types.ts'
import { serveEmptyLists } from '../test/emptyLists.ts'
import QuotePage from './QuotePage.tsx'

const quote = {
  id: 4, caseId: 7, version: 1, status: 'draft', subtotal: 100000, discount: 0, total: 100000, terms: '', signed: false, validUntil: '', expired: false,
  items: [{ trade: '水電', name: '配線', unit: '式', quantityMilli: 1000, unitPrice: 100000, brandModel: '', note: '', amount: 100000 }],
  sentAt: null, confirmedAt: null, confirmedBy: '', shareToken: '', createdAt: '2026-12-10T02:00:00Z',
} as Quote

const cleaning = { key: '細清', trade: '清潔', name: '細清', unit: '坪', quotes: 7, lastUnitPrice: 300 }
const covering = { key: '保護', trade: '保護', name: '保護工程', unit: '式', quotes: 6, lastUnitPrice: 12000 }

const usual = {
  quotes: 8, sameHouseType: true, unneeded: [],
  trades: [{ key: '清潔', trade: '清潔', quotes: 7, top: cleaning }, { key: '保護', trade: '保護', quotes: 6, top: covering }],
  items: [cleaning, covering],
}

function renderQuote({ status = 'draft', markStatus = 200, lessons = [] as TradeLesson[] } = {}) {
  const calls: { path: string; body: unknown }[] = []
  const answer = (path: string): unknown => {
    if (path.endsWith('/usual-items')) {
      return { ...usual, lessons }
    }
    if (path.endsWith('/unneeded-items')) {
      return { unneeded: [] }
    }
    if (path.endsWith('/payments')) {
      return { milestones: [{ id: 1, name: '簽約', amount: 100000, status: 'pending' }], suggested: [], designFees: [], advances: [], unbilledAdvances: [], splitBase: { basis: 'quote', total: 100000 } }
    }
    if (path.endsWith('/studio')) {
      return { name: '林設計', phone: '02-1234' }
    }
    if (path.includes('/quotes/')) {
      return path.endsWith('/send') ? { ...quote, status: 'sent', shareToken: 'tok' } : { ...quote, status, shareToken: status === 'draft' ? '' : 'tok' }
    }
    return /catalog|measurements|link-states|client-requests/.test(path) ? [] : { id: 7, name: '王宅', clientName: '王先生', areaPing: 0, budget: 0 }
  }
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const path = String(input)
      calls.push({ path, body: init?.body ? JSON.parse(String(init.body)) : null })
      const failed = path.endsWith('/unneeded-items') && markStatus !== 200
      return Promise.resolve(new Response(JSON.stringify(failed ? { error: 'x', message: '存不進去' } : answer(path)), { status: failed ? markStatus : 200, headers: { 'Content-Type': 'application/json' } }))
    }),
  )
  serveEmptyLists()
  render(
    <MemoryRouter initialEntries={['/quotes/4']}>
      <Routes>
        <Route path="/quotes/:quoteId" element={<QuotePage />} />
      </Routes>
    </MemoryRouter>,
  )
  return calls
}

describe('QuotePage missing items', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  it('mentions them once and adds a line without a quantity', async () => {
    renderQuote()
    fireEvent.click(await screen.findByRole('button', { name: /可能漏了 2 項/ }))
    expect(screen.queryByRole('button', { name: /可能漏了/ })).toBeNull()
    expect(screen.getByText('對照過去 8 份同屋況的報價')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '加入報價：清潔' }))
    expect(screen.getByText('可能漏了 1 項')).toBeInTheDocument()
    expect(screen.getByText('未填數量（坪） × NT$ 300')).toBeInTheDocument()
    expect(screen.getByText('總計').closest('.action-bar__total')).toHaveTextContent('100,000')

    fireEvent.click(screen.getByRole('button', { name: '去填數量' }))
    const quantity = await screen.findByLabelText('數量')
    expect(quantity).toHaveValue('')
    fireEvent.change(quantity, { target: { value: '28' } })
    expect(screen.queryByText('已加入「細清」，數量還沒填。')).toBeNull()
    expect(screen.getByText('總計').closest('.action-bar__total')).toHaveTextContent('108,400')
  })

  it('adds a lump sum as one, because nothing has to be measured', async () => {
    renderQuote()
    fireEvent.click(await screen.findByRole('button', { name: '加入報價：保護' }))
    expect(screen.getByText('已加入「保護工程」1 式。')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '去填數量' })).toBeNull()
    expect(screen.getByText('總計').closest('.action-bar__total')).toHaveTextContent('112,000')
  })

  it('asks for the quantity before sending instead of guessing one', async () => {
    const calls = renderQuote()
    fireEvent.click(await screen.findByRole('button', { name: '加入報價：清潔' }))
    expect(screen.getByRole('button', { name: /還有 1 項未填數量/ })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '送給業主確認' }))
    expect(await screen.findByText('請填這案的數量')).toBeInTheDocument()
    expect(calls.some(({ path }) => path.endsWith('/send'))).toBe(false)
  })

  it('puts each added trade where it belongs on site', async () => {
    renderQuote()
    fireEvent.click(await screen.findByRole('button', { name: '加入報價：清潔' }))
    fireEvent.click(screen.getByRole('button', { name: '加入報價：保護' }))
    expect([...document.querySelectorAll('.trade-group__name')].map((badge) => badge.textContent)).toEqual(['保護', '水電', '清潔'])
  })

  it('never blocks sending', async () => {
    const calls = renderQuote()
    await screen.findByRole('button', { name: /可能漏了 2 項/ })
    fireEvent.click(screen.getByRole('button', { name: '送給業主確認' }))
    await waitFor(() => expect(calls.some(({ path }) => path.endsWith('/send'))).toBe(true))
    await waitFor(() => expect(screen.queryByText(/可能漏了/)).toBeNull())
  })

  it('remembers what this case does not need and can put it back', async () => {
    const calls = renderQuote()
    fireEvent.click(await screen.findByRole('button', { name: '這案不需要：清潔' }))
    const skipped = screen.getByText('這案不需要的 1 項').closest('details') as HTMLElement
    expect(within(skipped).getByText('清潔')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '放回清單：清潔' }))
    expect(screen.queryByText(/這案不需要的/)).toBeNull()
    expect(calls.filter(({ path }) => path.endsWith('/unneeded-items')).map(({ body }) => body)).toEqual([
      { keys: ['trade:清潔'], unneeded: true },
      { keys: ['trade:清潔'], unneeded: false },
    ])
  })

  it('shows the item again when the choice could not be saved', async () => {
    renderQuote({ markStatus: 500 })
    fireEvent.click(await screen.findByRole('button', { name: '這案不需要：清潔' }))
    expect(await screen.findByText('存不進去')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '加入報價：清潔' })).toBeInTheDocument()
  })

  it('is not loaded for a sent quote', async () => {
    const calls = renderQuote({ status: 'sent' })
    await screen.findByText(/預覽業主畫面/)
    expect(calls.some(({ path }) => path.endsWith('/usual-items'))).toBe(false)
  })

  it('以前報少的工種收在同一塊，按知道了就收起並記住', async () => {
    const calls = renderQuote({ lessons: [{ key: '水電', trade: '水電', cases: 2, percent: 12 }] })
    const summary = await screen.findByText('可能漏了 2 項，水電以前報少了', { selector: '.missing-items__title' })
    fireEvent.click(summary)
    expect(screen.getByRole('list', { name: '以前報少的工種' })).toHaveTextContent('水電：最近 2 案實際比報的多花約 12%')
    fireEvent.click(screen.getByRole('button', { name: '知道了：水電' }))
    await waitFor(() => expect(screen.queryByRole('list', { name: '以前報少的工種' })).not.toBeInTheDocument())
    expect(calls.find(({ path }) => path.endsWith('/unneeded-items'))?.body).toEqual({ keys: ['lesson:水電'], unneeded: true })
  })
})
