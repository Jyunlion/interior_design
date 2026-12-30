import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CaseFurnishings, Furnishing } from '../api/types.ts'
import { stubLocks } from '../test/locks.ts'
import FurnishingsPage from './FurnishingsPage.tsx'

const thing = (name: string, value: Partial<Furnishing> = {}): Furnishing => ({ space: '客廳', name, state: 'idea', clientBuys: false, spec: '', price: null, budget: 0, ...value })
const empty: CaseFurnishings = { caseName: '林宅', clientName: '林小姐', placement: { on: '2027-01-15', name: '家具進場' }, rooms: [], lamps: [], others: [], spaces: ['客廳', '主臥'] }

function stub(list: CaseFurnishings) {
  const sent: { path: string; body: unknown }[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (init?.method && init.method !== 'GET') {
        sent.push({ path: `${init.method} ${url}`, body: init.body ? JSON.parse(String(init.body)) : null })
      }
      return Promise.resolve(new Response(JSON.stringify(url.endsWith('/selections-link') ? { token: 'tok' } : list), { headers: { 'Content-Type': 'application/json' } }))
    }),
  )
  return sent
}

function open() {
  const router = createMemoryRouter([{ path: '/cases/:caseId/furnishings', element: <FurnishingsPage /> }], { initialEntries: ['/cases/7/furnishings'] })
  render(<RouterProvider router={router} />)
}

describe('FurnishingsPage', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-28T02:00:00Z'))
    stubLocks()
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('lists several things of one room with a few taps', async () => {
    const sent = stub(empty)
    open()
    fireEvent.click(await screen.findByRole('button', { name: '＋ 列要買的' }))
    const form = within(screen.getByRole('group', { name: '客廳要買什麼' }))
    fireEvent.click(form.getByRole('button', { name: '沙發' }))
    fireEvent.click(form.getByRole('button', { name: '地毯' }))
    fireEvent.change(screen.getByLabelText('其他'), { target: { value: '展示架、沙發' } })
    fireEvent.click(screen.getByRole('button', { name: '業主自己買' }))
    fireEvent.click(screen.getByRole('button', { name: '列入 3 樣' }))
    await waitFor(() => expect(sent).toEqual([{ path: 'POST /api/cases/7/furnishings', body: { space: '客廳', names: ['沙發', '地毯', '展示架'], clientBuys: true } }]))
  })

  it('draws a thing without a photo with its size, and lists no totals before anything has an amount', async () => {
    stub({ ...empty, rooms: [{ name: '客廳', items: [thing('三人沙發', { size: '寬 220 cm 深 90 cm 高 80 cm' }), thing('單椅', { clientBuys: true })] }] })
    open()
    const room = await screen.findByRole('region', { name: '客廳' })
    expect(room.querySelector('[data-kind="sofa"]')).toHaveTextContent('寬 220深 90高 80')
    expect(room.querySelector('[data-kind="chair"]')).toHaveTextContent(/^$/)
    expect(document.body).not.toHaveTextContent('還沒有金額')
    expect(screen.queryByText('向業主收')).toBeNull()
  })

  it('puts the placement day and what blocks it above the rooms, and opens the first blocked item', async () => {
    stub({ ...empty, rooms: [{ name: '客廳', items: [thing('沙發', { blocks: true }), thing('地毯', { state: 'arrived', price: { min: 5000, max: 5000 } })] }] })
    open()
    const card = await screen.findByRole('region', { name: '擺場日' })
    expect(card).toHaveTextContent('擺場前還卡 1 件')
    expect(card.compareDocumentPosition(screen.getByRole('region', { name: '客廳' })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.getByRole('button', { name: /^地毯/ })).toHaveTextContent('到了')
    fireEvent.click(within(card).getByRole('button', { name: /還沒找款式/ }))
    expect(await screen.findByRole('link', { name: '加款式給業主選' })).toHaveAttribute('href', expect.stringContaining('tab=selections'))
  })

  it('hands an item to the client and records its budget', async () => {
    const sent = stub({ ...empty, rooms: [{ name: '客廳', items: [thing('沙發', { selectionId: 9, state: 'choosing', options: 2 })] }] })
    open()
    fireEvent.click(await screen.findByRole('button', { name: /^沙發/ }))
    fireEvent.click(await screen.findByRole('button', { name: '業主自己買' }))
    await waitFor(() => expect(sent).toHaveLength(1))
    expect(sent[0]).toEqual({ path: 'PUT /api/cases/7/furnishings', body: { space: '客廳', name: '沙發', selectionId: 9, clientBuys: true, budget: 0 } })
    fireEvent.change(screen.getByLabelText(/^預算/), { target: { value: '45000' } })
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    await waitFor(() => expect(sent).toHaveLength(2))
    expect(sent[1].body).toEqual({ space: '客廳', name: '沙發', selectionId: 9, clientBuys: false, budget: 45000 })
  })

  it('asks the client to choose through the selection link that already exists', async () => {
    const sent = stub({ ...empty, rooms: [{ name: '客廳', items: [thing('沙發', { selectionId: 9, state: 'unasked' })] }] })
    open()
    fireEvent.click(await screen.findByRole('button', { name: '請業主選（1 項）' }))
    expect(await screen.findByText('選材確認連結')).toBeTruthy()
    expect(sent.map(({ path }) => path)).toEqual(['POST /api/cases/7/selections-link'])
  })

  it('writes the deadline and what the client buys in the message, and marks the option over its budget', async () => {
    stub({ ...empty, rooms: [{ name: '客廳', items: [thing('沙發', { selectionId: 9, state: 'unasked', decideBy: '2027-01-08', clientBuys: true, options: 2, price: { min: 30000, max: 48000 }, budget: 40000, overBudget: [{ spec: 'L 型', by: 8000 }] })] }] })
    open()
    expect(await screen.findByRole('button', { name: /^沙發/ })).toHaveTextContent(/「L 型」比預算多/)
    fireEvent.click(screen.getByRole('button', { name: '請業主選（1 項）' }))
    const message = decodeURIComponent((await screen.findByRole('link', { name: '傳到 LINE' })).getAttribute('href') ?? '')
    expect(message).toContain('1/8（五）前決定：客廳 沙發（2 款選一款）')
    expect(message).toContain('您自己買的：客廳 沙發')
    expect(message).not.toMatch(/預算|40,000|48,000/)
  })

  it('moves the placement day where the client reads the move-in dates', async () => {
    const sent = stub(empty)
    open()
    fireEvent.click(await screen.findByRole('button', { name: '改日期' }))
    fireEvent.change(screen.getByLabelText('哪天擺場'), { target: { value: '2027-01-22' } })
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    await waitFor(() => expect(sent).toHaveLength(1))
    expect(sent[0]).toMatchObject({ body: { on: '2027-01-22', hidden: false } })
  })

  it('only shows an archived case', async () => {
    stub({ ...empty, archived: true, rooms: [{ name: '客廳', items: [thing('沙發')] }] })
    open()
    expect(await screen.findByRole('button', { name: /^沙發/ })).toBeDisabled()
    expect(screen.queryByRole('button', { name: '＋ 列要買的' })).toBeNull()
    expect(screen.queryByRole('button', { name: '改日期' })).toBeNull()
  })
})
