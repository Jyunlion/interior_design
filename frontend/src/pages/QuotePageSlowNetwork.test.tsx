import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Quote } from '../api/types.ts'
import { loadLimitMs } from '../lib/loadWithin.ts'
import { heldServer } from '../test/heldServer.ts'
import { settleEffects } from '../test/settle.ts'
import { emptyListAnswers } from '../test/emptyLists.ts'
import QuotePage from './QuotePage.tsx'

const quote: Quote = {
  id: 4, caseId: 7, version: 1, status: 'draft', subtotal: 30000, discount: 0, total: 30000,
  items: [{ trade: '木作', name: '天花板', unit: '坪', quantityMilli: 10000, unitPrice: 3000, brandModel: '', note: '', amount: 30000 }],
  sentAt: null, confirmedAt: null, confirmedBy: '', shareToken: '', createdAt: '2026-12-10T02:00:00Z', terms: '未含稅', signed: false, validUntil: '', expired: false,
}
const studio = { name: '木光', phone: '0912', lineId: 'wood', taxId: '', address: '', bankName: '', bankAccount: '', accountName: '', targetMarginPercent: 20, issuesInvoices: false }
const estimates = { estimates: [], budget: 0, budgetText: '' }
const paymentsOf = (milestones: unknown[]) => ({ milestones, suggested: [], designFees: [], advances: [], unbilledAdvances: [], splitBase: { basis: 'quote', total: 30000 } })
const milestone = { id: 1, name: '簽約', amount: 30000, status: 'pending', requestedAt: null }

const paymentsKey = 'GET /cases/7/payments'
const sendPath = '/quotes/4/send'

function openQuote(over: Partial<Quote> = {}, milestones: unknown[] = []) {
  const current = { ...quote, ...over }
  const server = heldServer({
    'PUT /quotes/4': () => ({ body: { ...current, terms: '儲存後' } }),
    'POST /quotes/4/send': { body: { ...current, status: 'sent', shareToken: 'tok' } },
    'GET /quotes/4/usual-items': { body: { trades: [], items: [], unneeded: [] } },
    'GET /quotes/4': { body: current },
    'GET /cases/7/estimates': { body: estimates },
    [paymentsKey]: { body: paymentsOf(milestones) },
    ...emptyListAnswers,
    'GET /cases/7/': { body: [] },
    'GET /cases/7': { body: { id: 7, name: '王宅', clientName: '王先生', areaPing: 30 } },
    'GET /studio': { body: studio },
    'GET /catalog': { body: [] },
  })
  return server
}

function show() {
  return render(
    <MemoryRouter initialEntries={['/quotes/4']}>
      <Routes>
        <Route path="/quotes/:quoteId" element={<QuotePage />} />
      </Routes>
    </MemoryRouter>,
  )
}

const pressSend = async () => fireEvent.click(await screen.findByRole('button', { name: '送給業主確認' }))

describe('sending a quote before the page finished loading', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  it('waits for the payments and then still asks about missing installments', async () => {
    const server = openQuote()
    const release = server.hold(paymentsKey)
    show()
    await pressSend()
    expect(await screen.findByRole('button', { name: '處理中…' })).toBeDisabled()
    expect(server.sent('POST', sendPath)).toHaveLength(0)

    release()
    expect(await screen.findByText('還沒設付款分期，業主看不到分幾期')).toBeVisible()
    expect(server.sent('POST', sendPath)).toHaveLength(0)
    fireEvent.click(screen.getByRole('button', { name: '照樣傳' }))
    await waitFor(() => expect(server.sent('POST', sendPath)).toHaveLength(1))
  })

  it('sends once by itself after the wait when nothing needs asking', async () => {
    const server = openQuote({}, [milestone])
    const release = server.hold(paymentsKey)
    show()
    await pressSend()
    await screen.findByRole('button', { name: '處理中…' })
    release()
    await waitFor(() => expect(server.sent('POST', sendPath)).toHaveLength(1))
    await settleEffects()
    expect(server.sent('POST', sendPath)).toHaveLength(1)
  })

  it('says what did not load, retries, and never sends unchecked by itself', async () => {
    const server = openQuote()
    const recover = server.fail(paymentsKey)
    show()
    await pressSend()
    expect(await screen.findByText(/付款分期沒載入/)).toBeVisible()
    expect(server.sent('POST', sendPath)).toHaveLength(0)

    recover()
    fireEvent.click(screen.getByRole('button', { name: '再試一次' }))
    expect(await screen.findByText('還沒設付款分期，業主看不到分幾期')).toBeVisible()
  })

  it('lets the designer send without the check when the data keeps failing', async () => {
    const server = openQuote()
    server.fail(paymentsKey)
    show()
    await pressSend()
    fireEvent.click(await screen.findByRole('button', { name: '不檢查，照樣傳' }))
    await waitFor(() => expect(server.sent('POST', sendPath)).toHaveLength(1))
  })

  it('stops waiting for a request that never answers', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const server = openQuote()
    server.hold(paymentsKey)
    show()
    await pressSend()
    await act(() => vi.advanceTimersByTimeAsync(loadLimitMs))
    expect(await screen.findByText(/付款分期沒載入/)).toBeVisible()
    expect(server.sent('POST', sendPath)).toHaveLength(0)
  })

  it('sends what was typed while it waited', async () => {
    const server = openQuote({}, [milestone])
    const release = server.hold(paymentsKey)
    show()
    await pressSend()
    fireEvent.change(screen.getByLabelText(/備註與條款/), { target: { value: '等待時補的條款' } })
    release()
    await waitFor(() => expect(server.sent('POST', sendPath)).toHaveLength(1))
    expect(server.sent('PUT', '/quotes/4').map(({ body }) => (body as { terms: string }).terms)).toEqual(['等待時補的條款'])
  })

  it('sends once when the send button is tapped twice', async () => {
    const server = openQuote({}, [milestone])
    show()
    await screen.findByText(/王宅/)
    await settleEffects()
    const release = server.hold('POST /quotes/4/send')
    const button = screen.getByRole('button', { name: '送給業主確認' })
    fireEvent.click(button)
    await screen.findByRole('button', { name: '處理中…' })
    fireEvent.click(button)
    await settleEffects()
    release()
    await screen.findByText(/已產生確認連結/)
    expect(server.sent('POST', sendPath)).toHaveLength(1)
  })
})

describe('saving a quote on a slow network', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  it('keeps what was typed while the save was on its way', async () => {
    const server = openQuote({}, [milestone])
    show()
    const terms = await screen.findByLabelText(/備註與條款/)
    fireEvent.change(terms, { target: { value: '先存這版' } })
    const release = server.hold('PUT /quotes/4')
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    fireEvent.change(terms, { target: { value: '先存這版，再補一句' } })
    release()
    expect(await screen.findByText(/剛改的還沒存/)).toBeVisible()
    expect(terms).toHaveValue('先存這版，再補一句')
    await waitFor(() => expect(screen.getByRole('button', { name: '儲存' })).toBeEnabled())
  })
})

describe('sharing a sent quote before the message is complete', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('holds the LINE button until the client name is known', async () => {
    const server = openQuote({ status: 'sent', shareToken: 'tok' })
    const release = server.hold('GET /cases/7')
    show()
    await screen.findByRole('region', { name: '業主連結' })
    expect(screen.queryByRole('link', { name: '傳到 LINE' })).toBeNull()
    release()
    const [link] = await screen.findAllByRole('link', { name: '傳到 LINE' })
    expect(decodeURIComponent(link.getAttribute('href') ?? '')).toContain('王先生')
  })
})
