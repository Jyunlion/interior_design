import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PriceCheck } from '../api/priceCheck.ts'
import type { RepriceQuotesInput } from '../api/types.ts'
import { pendingPrices, priceCheckPath, rememberPrices } from '../lib/pendingPrices.ts'
import { openQuote, priceCheck, repricedLine } from '../test/priceCheck.ts'
import PriceCheckPage from './PriceCheckPage.tsx'

const own = repricedLine({ position: 1, space: '主浴', price: 5200, ownPrice: true, cost: 3400 })

function json(body: unknown) {
  return Promise.resolve(new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } }))
}

function renderPage(checks: PriceCheck[], skipped: number[] = []) {
  const sent: RepriceQuotesInput[] = []
  const posted: string[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      posted.push(url)
      if (url.endsWith('/price-check/quotes')) {
        const body: RepriceQuotesInput = JSON.parse(String(init?.body))
        sent.push(body)
        const ids = body.quotes.map(({ quoteId }) => quoteId)
        return json({ updated: ids.filter((id) => !skipped.includes(id)), skipped: ids.filter((id) => skipped.includes(id)) })
      }
      return json(url.endsWith('/price-check') ? (checks.length > 1 ? checks.shift() : checks[0]) : {})
    }),
  )
  render(
    <MemoryRouter initialEntries={[priceCheckPath]}>
      <Routes>
        <Route path={priceCheckPath} element={<PriceCheckPage />} />
        <Route path="/catalog" element={<p>項目庫</p>} />
      </Routes>
    </MemoryRouter>,
  )
  return { sent, posted }
}

describe('PriceCheckPage', () => {
  beforeEach(() => rememberPrices([{ id: 1, oldPrice: 5000, newPrice: 5500, oldCost: 3000, newCost: 3400 }]))
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  it('updates the ticked drafts at once and undoes them', async () => {
    const before = priceCheck({ open: [openQuote({ lines: [repricedLine(), own] }), openQuote({ quoteId: 2, caseName: '王宅' }), openQuote({ quoteId: 3, caseName: '李宅' })] })
    const { sent } = renderPage([before, priceCheck({ open: [before.open[2]] }), before])
    fireEvent.click(await screen.findByRole('checkbox', { name: /李宅/ }))
    fireEvent.click(screen.getByRole('checkbox', { name: /主浴/ }))
    fireEvent.click(screen.getByRole('button', { name: '更新 2 份草稿' }))
    expect(await screen.findByText('✓ 已更新 2 份草稿')).toBeTruthy()
    expect(sent[0].quotes.map(({ quoteId, lines }) => [quoteId, lines.map(({ position, price, newPrice }) => [position, price, newPrice])])).toEqual([
      [1, [[0, 5000, 5500], [1, 5200, 5500]]],
      [2, [[0, 5000, 5500]]],
    ])
    await waitFor(() => expect(screen.queryByRole('checkbox', { name: /王宅/ })).toBeNull())
    fireEvent.click(screen.getByRole('button', { name: '復原剛更新的草稿' }))
    expect(await screen.findByText('已復原，草稿是原本的價錢。')).toBeTruthy()
    expect(sent[1].quotes[1].lines).toEqual([{ position: 0, name: '貼磚', price: 5500, newPrice: 5000, cost: 3400, newCost: 3000 }])
  })

  it('says which price was lowered for that client', async () => {
    renderPage([priceCheck({ open: [openQuote({ lines: [repricedLine({ price: 4500, ownPrice: true, usualPrice: 5000 })] })] })])
    expect(await screen.findByRole('checkbox', { name: /貼磚.*只降給這位客人，平常 NT\$.5,000.*4,500/ })).not.toBeChecked()
  })

  it('says which draft changed meanwhile', async () => {
    renderPage([priceCheck({ open: [openQuote()] })], [1])
    fireEvent.click(await screen.findByRole('button', { name: '更新 1 份草稿' }))
    expect(await screen.findByText('「陳宅」的內容剛改過，這次沒有更新，請再看一次。')).toBeTruthy()
    expect(screen.queryByText(/已更新/)).toBeNull()
  })

  it('leaves a draft with unsaved typing on this device alone', async () => {
    localStorage.setItem('quoteDraft:1', JSON.stringify({ drafts: [] }))
    renderPage([priceCheck({ open: [openQuote()] })])
    expect(await screen.findByRole('link', { name: '去儲存' })).toBeTruthy()
    expect((screen.getByRole('checkbox', { name: /陳宅/ }) as HTMLInputElement).disabled).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: '看完了' }))
    expect(await screen.findByText('項目庫')).toBeTruthy()
    expect(pendingPrices()).toEqual([])
  })

  it('offers a new version for a sent quote and only shows a signed one', async () => {
    const { posted, sent } = renderPage([priceCheck({ open: [openQuote({ status: 'sent' })], signed: [{ caseId: 9, caseName: '林宅', revenue: 100000, profit: 30000, profitAfter: 26000, atMost: false }] })])
    const signed = await screen.findByRole('region', { name: '已簽的報價' })
    expect(within(signed).getByText('少 NT$\u00a04,000', { collapseWhitespace: false })).toBeTruthy()
    expect(within(signed).queryByRole('button')).toBeNull()
    expect(screen.queryByRole('checkbox')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '改成第 3 版：陳宅' }))
    expect(await screen.findByText(/第 3 版草稿開好了/)).toBeTruthy()
    expect(posted).toContain('/api/quotes/1/next-version')
    expect(sent).toEqual([])
  })
})
