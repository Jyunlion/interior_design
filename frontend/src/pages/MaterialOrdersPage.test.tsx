import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { OpenMaterialOrder } from '../api/types.ts'
import MaterialOrdersPage from './MaterialOrdersPage.tsx'

const base: OpenMaterialOrder = {
  id: 1,
  caseId: 7,
  caseName: '林宅',
  caseAddress: '台北市信義路 1 號',
  item: '木皮',
  vendor: '林木行',
  note: '',
  trade: '木作',
  orderedOn: '2026-12-10',
  expectedOn: '2026-12-17',
  arrivedOn: '',
  crewStartsOn: '',
  warnings: ['overdue'],
  expenseId: null,
  expenseAmount: 0,
  selectionId: null,
  createdAt: '2026-12-10T02:00:00Z',
}

const orders: OpenMaterialOrder[] = [
  base,
  { ...base, id: 2, caseId: 8, caseName: '陳宅', item: '地磚', vendor: '大同建材', trade: '泥作', expectedOn: '2026-12-25', crewStartsOn: '2026-12-23', warnings: ['late_for_crew'] },
  { ...base, id: 3, item: '壁磚', vendor: '大同建材', trade: '', expectedOn: '2026-12-22', warnings: [] },
  { ...base, id: 4, caseId: 8, caseName: '陳宅', item: '乳膠漆', vendor: '', trade: '', expectedOn: '', warnings: [] },
]

type Call = { method: string; url: string }

function stubApi(list: OpenMaterialOrder[]) {
  const calls: Call[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      const method = init?.method ?? 'GET'
      calls.push({ method, url })
      const body = method === 'GET' ? { orders: list } : list[0]
      return Promise.resolve(new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } }))
    }),
  )
  return calls
}

function renderPage(path = '/materials') {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/materials" element={<MaterialOrdersPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

function lineText(link: HTMLElement): string {
  return decodeURIComponent((link.getAttribute('href') ?? '').split('text=')[1])
}

describe('MaterialOrdersPage', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-19T02:00:00Z'))
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('groups open orders by urgency with links to each case', async () => {
    stubApi(orders)
    renderPage()

    expect(await screen.findByText('2 個案件共 4 項還沒到')).toBeInTheDocument()
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['逾期未到 1 項', '到貨晚於進場 1 項', '等待到貨 1 項', '到貨日未定 1 項'])
    const overdue = within(screen.getByRole('region', { name: '逾期未到' }))
    expect(overdue.getByRole('link', { name: '林宅 ›' })).toHaveAttribute('href', '/cases/7?tab=selections#material-orders')
    expect(overdue.getByText('逾期未到 2 天')).toBeInTheDocument()
    expect(overdue.getByText('林木行・木作用')).toBeInTheDocument()
    const late = within(screen.getByRole('region', { name: '到貨晚於進場' }))
    expect(late.getByText('到貨晚於進場：泥作 12/23（三）進場')).toBeInTheDocument()
    expect(lineText(late.getByRole('link', { name: 'LINE 問廠商' }))).toContain('大同建材您好，想確認「陳宅」訂的 地磚')
    expect(screen.getByRole('region', { name: '到貨日未定' })).toHaveTextContent('乳膠漆')
  })

  it('marks an order arrived in one tap and can undo it', async () => {
    const calls = stubApi(orders)
    renderPage()

    fireEvent.click(await screen.findByRole('button', { name: '已到貨：木皮' }))
    expect(await screen.findByRole('button', { name: '復原（改回未到）：木皮' })).toBeInTheDocument()
    expect(screen.getByText('今天到貨')).toBeInTheDocument()
    expect(screen.getByText('2 個案件共 3 項還沒到')).toBeInTheDocument()
    expect(calls.at(-1)).toEqual({ method: 'POST', url: '/api/material-orders/1/arrived' })

    fireEvent.click(screen.getByRole('button', { name: '復原（改回未到）：木皮' }))
    expect(await screen.findByRole('button', { name: '已到貨：木皮' })).toBeInTheDocument()
    expect(calls.at(-1)).toEqual({ method: 'POST', url: '/api/material-orders/1/reopen' })
  })

  it('records a just-arrived order as an expense with the vendor prefilled', async () => {
    const arrived = { ...base, arrivedOn: '2026-12-19', warnings: [] }
    const bodies: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (init?.body) {
          bodies.push(String(init.body))
        }
        const body = url.endsWith('/expense') ? { ...arrived, expenseId: 5, expenseAmount: 9000 } : url.endsWith('/arrived') ? arrived : { orders: [base] }
        return Promise.resolve(new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } }))
      }),
    )
    renderPage()
    expect(await screen.findByText('木皮')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '記成支出：木皮' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '已到貨：木皮' }))
    fireEvent.click(await screen.findByRole('button', { name: '記成支出：木皮' }))
    expect(screen.getByLabelText('付給誰')).toHaveValue('林木行')
    expect(screen.getByLabelText('備註（選填）')).toHaveValue('木皮')
    fireEvent.change(screen.getByLabelText('金額（NT$）'), { target: { value: '9000' } })
    fireEvent.click(screen.getByRole('button', { name: '記成支出' }))
    expect(await screen.findByText('已記支出 NT$ 9,000')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /記成支出/ })).toBeNull()
    expect(screen.getByRole('button', { name: '復原（改回未到）：木皮' })).toBeInTheDocument()
    expect(JSON.parse(bodies.at(-1) ?? '{}')).toMatchObject({ payee: '林木行', trade: '木作', amount: 9000, spentOn: '2026-12-19' })
  })

  it('filters by vendor and asks that vendor about all of its orders at once', async () => {
    stubApi(orders)
    renderPage()

    fireEvent.click(await screen.findByRole('button', { name: '大同建材 2' }))
    expect(screen.queryByText('木皮')).not.toBeInTheDocument()
    expect(screen.getByText('地磚')).toBeInTheDocument()
    const ask = lineText(screen.getByRole('link', { name: 'LINE 一次問大同建材（2 項）' }))
    expect(ask).toContain('1. 陳宅：地磚')
    expect(ask).toContain('2. 林宅：壁磚')

    fireEvent.click(screen.getByRole('button', { name: '全部 4' }))
    expect(screen.getByText('木皮')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /LINE 一次問/ })).not.toBeInTheDocument()
  })

  it('says everything has arrived when nothing is open', async () => {
    stubApi([])
    renderPage()

    expect(await screen.findByText(/所有進行中案件的材料都到了/)).toBeInTheDocument()
  })
})
