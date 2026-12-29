import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { LeftOutItem, Quote } from '../api/types.ts'
import { serveEmptyLists } from '../test/emptyLists.ts'
import QuotePage from './QuotePage.tsx'

const quote: Quote = {
  id: 4, caseId: 7, version: 1, status: 'draft', subtotal: 30000, discount: 0, total: 30000,
  items: [{ trade: '空調', name: '冷氣配管', unit: '式', quantityMilli: 1000, unitPrice: 30000, brandModel: '', note: '', amount: 30000 }],
  sentAt: null, confirmedAt: null, confirmedBy: '', shareToken: '', createdAt: '2026-12-10T02:00:00Z', terms: '保固一年', signed: false, validUntil: '', expired: false,
}

const studio = { name: '小宅設計', phone: '0912345678', lineId: '', bankAccount: '' }
const milestones = [{ id: 1, name: '簽約', amount: 30000, received: 0, status: 'pending' }]

type Body = { exclusions?: string[]; leftOut?: LeftOutItem[] }

function openQuote(exclusions: string[], leftOut: LeftOutItem[] = []) {
  const calls: { method: string; url: string; body: Body }[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      const body = init?.body ? (JSON.parse(String(init.body)) as Body) : {}
      if (init?.method) {
        calls.push({ method: init.method, url, body })
      }
      const answer = url.endsWith('/studio') ? studio
        : url.endsWith('/payments') ? { milestones }
          : url.endsWith('/link-states') ? []
            : url.includes('/quotes/') ? { ...quote, exclusions: body.exclusions ?? exclusions, leftOut: body.leftOut ?? leftOut }
              : { id: 7, name: '王宅', clientName: '王先生', areaPing: 30 }
      return Promise.resolve(new Response(JSON.stringify(answer), { headers: { 'Content-Type': 'application/json' } }))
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

async function send() {
  await waitFor(() => expect(fetch).toHaveBeenCalledWith('/api/studio', expect.anything()))
  fireEvent.click(await screen.findByRole('button', { name: '送給業主確認' }))
}

describe('QuotePage exclusions', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  it('saves the list with the quote', async () => {
    const calls = openQuote(['窗簾'])
    fireEvent.click(await screen.findByRole('button', { name: '加入不含：家電' }))
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    await waitFor(() => expect(calls.find(({ method }) => method === 'PUT')?.body.exclusions).toEqual(['窗簾', '家電']))
  })

  it('warns before sending when an exclusion is also an item, and sends anyway on request', async () => {
    const calls = openQuote(['冷氣配管'])
    const sent = () => calls.some(({ url }) => url === '/api/quotes/4/send')
    await send()
    expect(await screen.findByRole('alert')).toHaveTextContent('「不含這些」寫了「冷氣配管」，報價裡卻有「冷氣配管」')
    expect(sent()).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: '回去改' }))
    expect(screen.queryByRole('alert')).toBeNull()
    await send()
    fireEvent.click(await screen.findByRole('button', { name: '照樣傳' }))
    await waitFor(() => expect(sent()).toBe(true))
  })

  const wall: LeftOutItem = { trade: '木作', name: '電視牆', space: '', how: 'drop', left: 0, line: '電視牆（這次不做）', pending: true }

  it('shows what the trial left out before sending, and sends once confirmed', async () => {
    const calls = openQuote(['窗簾', wall.line], [wall])
    const sent = () => calls.some(({ url }) => url === '/api/quotes/4/send')
    await send()
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('電視牆（這次不做）')
    expect(alert).not.toHaveTextContent('窗簾')
    expect(sent()).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: '回去改' }))
    fireEvent.click(screen.getByRole('button', { name: '不寫：電視牆（這次不做）' }))
    fireEvent.click(screen.getByRole('button', { name: '復原「電視牆（這次不做）」' }))
    await send()
    fireEvent.click(await screen.findByRole('button', { name: '照樣傳' }))
    await waitFor(() => expect(sent()).toBe(true))
  })

  it('asks nothing about a line already confirmed, and flags an item put back', async () => {
    const calls = openQuote(['冷氣配管（之後再做）', wall.line], [{ ...wall, name: '冷氣配管', how: 'later', line: '冷氣配管（之後再做）', pending: false }, { ...wall, pending: false }])
    await send()
    expect(await screen.findByRole('alert')).toHaveTextContent('「不含這些」寫了「冷氣配管（之後再做）」，報價裡卻有「冷氣配管」')
    fireEvent.click(screen.getByRole('button', { name: '照樣傳' }))
    await waitFor(() => expect(calls.some(({ url }) => url === '/api/quotes/4/send')).toBe(true))
  })

  it('does not ask when nothing contradicts', async () => {
    const calls = openQuote(['窗簾'])
    await send()
    await waitFor(() => expect(calls.some(({ url }) => url === '/api/quotes/4/send') || screen.queryByRole('alert') !== null).toBe(true))
    expect(screen.queryByText(/「不含這些」寫了/)).toBeNull()
  })
})
