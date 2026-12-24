import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { LineItem, LineItemView, Quote } from '../api/types.ts'
import ChangeOrderPage from './ChangeOrderPage.tsx'
import QuotePage from './QuotePage.tsx'

const line = (name: string): LineItemView => ({ trade: '木作', name, unit: '式', quantityMilli: 1000, unitPrice: 3000, brandModel: '', note: '', amount: 3000 })

const quote: Quote = {
  id: 4,
  caseId: 7,
  version: 1,
  status: 'draft',
  subtotal: 9000,
  discount: 0,
  total: 9000,
  items: [line('天花板'), line('櫃體'), line('層板')],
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

type Saved = { path: string; body: { items: LineItem[] } }

let saves: Saved[] = []

function answer(body: unknown) {
  return Promise.resolve(new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } }))
}

beforeEach(() => {
  saves = []
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: () => undefined, removeEventListener: () => undefined }))
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const path = String(input)
      if (init?.method && init.method !== 'GET') {
        const body = init.body ? (JSON.parse(String(init.body)) as Saved['body']) : { items: [] }
        saves.push({ path: `${init.method} ${path}`, body })
        return answer(path.includes('/change-orders') ? { ...changeOrder, ...body } : { ...quote, items: body.items })
      }
      const known: Record<string, unknown> = { '/api/quotes/4': quote, '/api/change-orders/9': changeOrder, '/api/cases/7': { id: 7, name: '王宅', clientName: '王先生', areaPing: 30 } }
      return known[path] ? answer(known[path]) : Promise.resolve(new Response('{}', { status: 404 }))
    }),
  )
})

afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
})

const changeOrder = { id: 9, caseId: 7, number: 1, title: '追加', reason: '', status: 'draft', items: quote.items, photoIds: [], extraDays: 0, replyDays: 0, total: 9000, shareToken: '' }

async function open(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/quotes/:quoteId" element={<QuotePage />} />
        <Route path="/change-orders/:orderId" element={<ChangeOrderPage />} />
      </Routes>
    </MemoryRouter>,
  )
  await screen.findByLabelText('第 3 項單價')
}

const cell = (position: number, column: string) => screen.getByLabelText<HTMLInputElement>(`第 ${position} 項${column}`)

function fill(position: number, column: string, value: string) {
  act(() => cell(position, column).focus())
  fireEvent.change(cell(position, column), { target: { value } })
}

it('lists every wrong cell before anything else when sending, and goes to the first one', async () => {
  await open('/quotes/4')
  fill(1, '數量', '')
  fill(2, '單價', '-5000')
  fill(3, '單價', '')
  fireEvent.click(screen.getByRole('button', { name: '送給業主確認' }))
  expect(await screen.findByText('還有 3 格要改：第 1 項「天花板」未填數量、第 2 項「櫃體」單價不收負數、第 3 項「層板」未填單價。')).toBeInTheDocument()
  await waitFor(() => expect(cell(1, '數量')).toHaveFocus())
  expect(cell(2, '單價')).toHaveAttribute('aria-invalid', 'true')
  expect(cell(3, '單價')).toHaveAttribute('aria-invalid', 'true')
  expect(screen.getByRole('button', { name: /還有 3 格要改/ })).toBeInTheDocument()
  expect(saves).toEqual([])
})

it('goes to the discount from a negative price', async () => {
  await open('/quotes/4')
  fill(2, '單價', '-5000')
  act(() => cell(1, '項目').focus())
  fireEvent.click(within(cell(2, '項目').closest('tr') as HTMLElement).getByRole('button', { name: '折抵請填優惠折讓 ›' }))
  expect(screen.getByLabelText(/優惠折讓/)).toHaveFocus()
})

it('saves with Ctrl+S from the cell being typed in, and stays there', async () => {
  await open('/quotes/4')
  fill(2, '單價', '=6000*2')
  expect(fireEvent.keyDown(cell(2, '單價'), { key: 's', ctrlKey: true })).toBe(false)
  await waitFor(() => expect(saves).toHaveLength(1))
  expect(saves[0].body.items[1].unitPrice).toBe(12000)
  expect(await screen.findByText('已儲存', { selector: '[role="status"]' })).toBeInTheDocument()
  expect(cell(2, '單價')).toHaveFocus()
  fireEvent.keyDown(cell(2, '單價'), { key: 'z', ctrlKey: true })
  expect(cell(2, '單價')).toHaveValue('3000')
  fill(2, '單價', '')
  expect(fireEvent.keyDown(cell(2, '單價'), { key: 's', metaKey: true })).toBe(false)
  expect(await screen.findByText('還有 1 格要改，先暫存在這台裝置')).toBeInTheDocument()
  expect(saves).toHaveLength(1)
})

it('does the same on a change order draft', async () => {
  await open('/change-orders/9')
  fill(1, '數量', '')
  fill(3, '單價', '')
  fireEvent.click(screen.getByRole('button', { name: '送給業主簽認' }))
  expect(await screen.findByText('還有 2 格要改：第 1 項「天花板」未填數量、第 3 項「層板」未填單價。')).toBeInTheDocument()
  await waitFor(() => expect(cell(1, '數量')).toHaveFocus())
  fill(1, '數量', '2')
  fill(3, '單價', '=100*3')
  fireEvent.keyDown(cell(3, '單價'), { key: 's', ctrlKey: true })
  await waitFor(() => expect(saves).toHaveLength(1))
  expect(saves[0].body.items.map(({ unitPrice }) => unitPrice)).toEqual([3000, 3000, 300])
  expect(await screen.findByText('已儲存')).toBeInTheDocument()
})
