import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { OpenMaterialOrder } from '../api/types.ts'
import { pickFromRowMenu } from '../test/rowMenu.ts'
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
        <Route path="/cases/:id" element={<CasePlace />} />
      </Routes>
    </MemoryRouter>,
  )
}

async function findRow(item: string): Promise<HTMLElement> {
  return (await screen.findByText(item)).closest('li') as HTMLElement
}

async function openRow(item: string) {
  fireEvent.click(within(await findRow(item)).getByRole('button', { expanded: false }))
}

function CasePlace() {
  const { pathname, search, hash } = useLocation()
  return <p>案件 {pathname.replace('/cases/', '') + search + hash}</p>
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

  it('puts what holds up a crew first and asks that vendor without opening the row', async () => {
    stubApi(orders)
    renderPage()

    expect(await screen.findByText('2 個案件共 4 項還沒到')).toBeInTheDocument()
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['會耽誤進場 1 項', '逾期未到 1 項', '到貨日未定 1 項', '下週到 1 項'])
    const late = within(screen.getByRole('region', { name: '會耽誤進場' }))
    expect(late.getByText('泥作 12/23（三）進場，晚 2 天到')).toBeInTheDocument()
    expect(late.getByText('12/25（五）到・陳宅・大同建材')).toBeInTheDocument()
    const ask = late.getByRole('link', { name: 'LINE 問廠商：地磚' })
    expect(ask).toHaveTextContent('問廠商')
    expect(lineText(ask)).toContain('大同建材您好，想確認「陳宅」訂的 地磚')
    expect(late.queryByRole('button', { name: /已到貨/ })).toBeNull()
    expect(within(screen.getByRole('region', { name: '逾期未到' })).getByText('原訂 12/17（四）到・林宅・林木行')).toBeInTheDocument()
    expect(screen.getByText('逾期未到 2 天')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: '到貨日未定' })).getByRole('button', { name: '填到貨日：乳膠漆' })).toBeInTheDocument()
    const nextWeek = within(screen.getByRole('region', { name: '下週到' }))
    expect(nextWeek.queryByRole('link')).toBeNull()
  })

  it('opens the actions in place, asks about every order of the vendor and leads to the case', async () => {
    stubApi(orders)
    renderPage()

    const row = await findRow('壁磚')
    const toggle = within(row).getByRole('button', { name: /^壁磚/ })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(toggle)
    expect(within(row).getByRole('button', { name: '已到貨：壁磚' })).toBeInTheDocument()
    expect(within(row).getByRole('link', { name: 'LINE 問廠商：壁磚' })).toBeInTheDocument()
    expect(lineText(within(row).getByRole('link', { name: 'LINE 一次問大同建材（2 項）' }))).toContain('陳宅：地磚')
    pickFromRowMenu('只看大同建材', { within: row })
    expect(screen.queryByText('木皮')).toBeNull()
    pickFromRowMenu('到案件修改', { within: row })
    expect(await screen.findByText('案件 7?tab=selections#material-orders')).toBeInTheDocument()
  })

  it('shows the photo of the matching selection when there is one', async () => {
    stubApi([{ ...base, photoId: 31 }, orders[1]])
    renderPage()

    expect((await findRow('木皮')).querySelector('img')).toHaveAttribute('src', expect.stringContaining('/photos/31'))
    expect((await findRow('地磚')).querySelector('img')).toBeNull()
  })

  it('marks an order arrived in one tap and can undo it', async () => {
    const calls = stubApi(orders)
    renderPage()

    await openRow('木皮')
    fireEvent.click(screen.getByRole('button', { name: '已到貨：木皮' }))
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
    await openRow('木皮')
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

  it('changes the arrival day in place, warns about the crew and undoes it', async () => {
    const tile: OpenMaterialOrder = { ...orders[2], trade: '泥作', crewStartsOn: '2026-12-23', crewVisitId: 40 }
    const days: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
        const sent = init?.body ? JSON.parse(String(init.body)) : null
        if (sent) {
          days.push(sent.expectedOn)
        }
        const saved = sent && { ...tile, ...sent, warnings: sent.expectedOn > '2026-12-23' ? ['late_for_crew'] : [] }
        return Promise.resolve(new Response(JSON.stringify(saved ?? { orders: [tile] }), { headers: { 'Content-Type': 'application/json' } }))
      }),
    )
    renderPage()
    await openRow('壁磚')
    const row = await findRow('壁磚')
    fireEvent.click(within(row).getByRole('button', { name: '改到貨日：壁磚' }))
    const day = within(row).getByLabelText('預計到貨日')
    expect(day).toHaveValue('2026-12-22')
    fireEvent.change(day, { target: { value: '2026-12-01' } })
    fireEvent.blur(day)
    expect(within(row).getByText('不能早於下訂日 12/10（四）')).toBeInTheDocument()

    fireEvent.change(day, { target: { value: '2026-12-23' } })
    expect(await within(row).findByText('泥作 12/23（三）進場，當天才到')).toBeInTheDocument()
    fireEvent.change(day, { target: { value: '2026-12-25' } })
    expect(await within(row).findByText('泥作 12/23（三）進場，晚 2 天到')).toBeInTheDocument()
    expect(within(row).getByText('✓ 到貨日改成 12/25（五）')).toBeInTheDocument()
    expect(within(row).getByRole('link', { name: '改泥作進場日' })).toHaveAttribute('href', '/cases/7?tab=schedule#schedule-40')

    fireEvent.click(within(row).getByRole('button', { name: '復原到貨日：壁磚' }))
    expect(await within(row).findByText('✓ 已改回 12/22（二）')).toBeInTheDocument()
    expect(within(row).queryByRole('link', { name: '改泥作進場日' })).toBeNull()
    expect(days).toEqual(['2026-12-23', '2026-12-25', '2026-12-22'])
  })

  it('says everything has arrived when nothing is open', async () => {
    stubApi([])
    renderPage()

    expect(await screen.findByText(/所有進行中案件的材料都到了/)).toBeInTheDocument()
  })
})
