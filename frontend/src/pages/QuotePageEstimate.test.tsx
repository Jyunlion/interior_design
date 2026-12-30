import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Quote } from '../api/types.ts'
import { serveEmptyLists } from '../test/emptyLists.ts'
import { printedText } from '../test/printed.ts'
import QuotePage from './QuotePage.tsx'

const quote = {
  id: 4, caseId: 7, version: 1, status: 'draft', subtotal: 520000, discount: 0, total: 520000, terms: '', signed: false, validUntil: '', expired: false,
  items: [
    { trade: '水電工程', name: '配線', unit: '式', quantityMilli: 1000, unitPrice: 420000, brandModel: '', note: '', amount: 420000 },
    { trade: '冷氣', name: '分離式', unit: '式', quantityMilli: 1000, unitPrice: 100000, brandModel: '', note: '', amount: 100000 },
  ],
  sentAt: null, confirmedAt: null, confirmedBy: '', shareToken: '', createdAt: '2026-12-10T02:00:00Z',
} as Quote

const estimate = {
  id: 3, version: 1, status: 'sent', sentAt: '2026-12-01T02:00:00Z', givenAt: '2026-12-01T02:05:00Z', taxRate: 0,
  lines: [{ name: '水電', included: true, low: 310000, high: 400000, basis: 'cases', cases: 3 }, { name: '冷氣', included: false, low: 0, high: 0, basis: '', cases: 0 }],
  subtotal: { low: 310000, high: 400000 }, tax: { low: 0, high: 0 }, total: { low: 310000, high: 400000 },
}

function renderQuote(basis: 'quote' | 'contract', status: Quote['status'] = 'draft') {
  const sent: string[] = []
  const answer = (path: string): unknown => {
    if (path.endsWith('/estimates')) {
      return { budget: 0, budgetText: '', estimates: [{ ...estimate, shareToken: 'est' }] }
    }
    if (path.endsWith('/payments')) {
      return { milestones: [{ id: 1, name: '簽約', amount: 520000, status: 'pending' }], suggested: [], designFees: [], advances: [], unbilledAdvances: [], splitBase: { basis, total: 520000 } }
    }
    if (path.endsWith('/studio')) {
      return { name: '林設計', phone: '02-1234' }
    }
    if (path.includes('/quotes/')) {
      return path.endsWith('/send') ? { ...quote, status: 'sent', shareToken: 'tok' } : { ...quote, status, sentAt: status === 'draft' ? null : '2026-12-11T02:00:00Z', shareToken: status === 'draft' ? '' : 'tok' }
    }
    return /catalog|measurements|link-states|client-requests/.test(path) ? [] : { id: 7, name: '王宅', clientName: '王先生', areaPing: 0, budget: 0 }
  }
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL) => {
      const path = String(input)
      if (path.endsWith('/send')) {
        sent.push(path)
      }
      return Promise.resolve(new Response(JSON.stringify(answer(path)), { headers: { 'Content-Type': 'application/json' } }))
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
  return sent
}

describe('QuotePage estimate comparison', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  it('compares per group and in total, and warns before sending', async () => {
    const sent = renderQuote('quote')
    const compared = await screen.findByRole('region', { name: '和概算比較' })
    expect(compared).toHaveTextContent('超出最高 NT$ 120,000（30%）')
    expect(printedText()).not.toMatch(/概算|下載 Excel/)
    expect(compared).toHaveTextContent('高於概算')
    expect(compared).toHaveTextContent('概算說好不包含')

    fireEvent.click(screen.getByRole('button', { name: '送給業主確認' }))
    expect(await screen.findByText(/這份報價比第 1 版概算的最高/)).toHaveTextContent('業主看過那份概算')
    expect(sent).toHaveLength(0)
    const scroll = vi.fn()
    const original = Element.prototype.scrollIntoView
    Element.prototype.scrollIntoView = scroll
    fireEvent.click(await screen.findByRole('button', { name: '↓ 傳之前對一次' }))
    expect(screen.queryByRole('button', { name: '送給業主確認' })).toBeNull()
    await waitFor(() => expect(scroll).toHaveBeenCalled())
    Element.prototype.scrollIntoView = original
    fireEvent.click(screen.getByRole('button', { name: '照樣傳' }))
    await waitFor(() => expect(sent).toHaveLength(1))
  })

  it('writes an editable explanation into the LINE text of a sent quote and remembers the edit', async () => {
    renderQuote('quote', 'sent')
    const field = await screen.findByLabelText(/LINE 訊息會附這段說明/)
    const suggested = '這份報價 NT$ 520,000（未稅），比先前概算的最高 NT$ 400,000 多 NT$ 120,000。主要是「水電」比概算高。概算時不包含的「冷氣」，這次有列進報價，共 NT$ 100,000（未稅）。'
    const lineText = () => screen.getAllByRole('link', { name: '傳到 LINE' }).map((link) => new URL(link.getAttribute('href') ?? '').searchParams.get('text') ?? '')
    expect(field).toHaveValue(suggested)
    const bar = within(screen.getByRole('contentinfo'))
    expect(bar.getByText('LINE 訊息會附上和概算不同的說明')).toBeInTheDocument()
    fireEvent.click(bar.getByRole('button', { name: '看說明' }))
    expect(field.closest('[tabindex]')).toHaveFocus()
    expect(lineText()).toHaveLength(1)
    lineText().forEach((text) => expect(text).toContain(`。\n${suggested}\n請點連結看明細`))

    fireEvent.change(field, { target: { value: '多了冷氣，電話跟您說明' } })
    lineText().forEach((text) => {
      expect(text).toContain('多了冷氣，電話跟您說明')
      expect(text).not.toContain('120,000')
    })
    cleanup()
    renderQuote('quote', 'sent')
    expect(await screen.findByLabelText(/LINE 訊息會附這段說明/)).toHaveValue('多了冷氣，電話跟您說明')
    fireEvent.click(screen.getByRole('button', { name: '改回建議的說明' }))
    fireEvent.change(screen.getByLabelText(/LINE 訊息會附這段說明/), { target: { value: '' } })
    lineText().forEach((text) => expect(text).toContain('共 NT$ 520,000，請點連結'))
    expect(screen.queryByText('LINE 訊息會附上和概算不同的說明')).toBeNull()
  })

  it('does not explain an estimate once there is a signed contract', async () => {
    renderQuote('contract', 'sent')
    await screen.findByText(/付款分期/)
    expect(screen.queryByLabelText(/LINE 訊息會附這段說明/)).toBeNull()
  })

  it('does not stop a new version of a signed quote', async () => {
    const sent = renderQuote('contract')
    await screen.findByRole('region', { name: '和概算比較' })
    await screen.findByText(/付款分期/)
    fireEvent.click(screen.getByRole('button', { name: '送給業主確認' }))
    await waitFor(() => expect(sent).toHaveLength(1))
  })

  it('follows edits and stays quiet inside the range', async () => {
    renderQuote('quote')
    await screen.findByRole('region', { name: '和概算比較' })
    fireEvent.change(screen.getByLabelText(/優惠折讓/), { target: { value: '150000' } })
    expect(screen.getByRole('region', { name: '和概算比較' })).toHaveTextContent('在概算範圍內')
  })
})
