import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Case, MaterialOrder, Selection } from '../../api/types.ts'
import CaseMaterialOrders from './CaseMaterialOrders.tsx'
import { pickFromRowMenu } from '../../test/rowMenu.ts'

const tile: MaterialOrder = {
  id: 1,
  caseId: 7,
  item: '霧面灰地磚',
  vendor: '大同建材',
  note: '40 箱',
  trade: '泥作',
  orderedOn: '2026-12-15',
  expectedOn: '2026-12-16',
  arrivedOn: '',
  crewStartsOn: '2026-12-15',
  warnings: ['late_for_crew', 'overdue'],
  expenseId: null,
  expenseAmount: 0,
  selectionId: null,
  createdAt: '2026-12-15T02:00:00Z',
}

const faucet: MaterialOrder = { ...tile, id: 2, item: '龍頭', vendor: '', note: '', trade: '', expectedOn: '', arrivedOn: '2026-12-18', crewStartsOn: '', warnings: [] }

const confirmed: Selection = {
  id: 5,
  caseId: 7,
  location: '客浴',
  item: '壁磚',
  spec: '白色亮面',
  note: '',
  trade: '',
  photoIds: [],
  status: 'confirmed',
  confirmedAt: '2026-12-10T02:00:00Z',
  confirmedBy: '王小姐',
  createdAt: '2026-12-09T02:00:00Z',
}

const caseData = { id: 7, name: '林宅', address: '台北市信義路 1 號' } as Case

function json(body: unknown, status = 200) {
  return Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }))
}

type Call = { method: string; url: string; body?: string }

function stubApi(orders: MaterialOrder[]) {
  const calls: Call[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      const method = init?.method ?? 'GET'
      calls.push({ method, url, body: init?.body ? String(init.body) : undefined })
      if (url.endsWith('/selections')) {
        return json([confirmed, { ...confirmed, id: 6, item: '地磚', status: 'draft' }])
      }
      if (method === 'GET') {
        return json({ orders, trades: [{ trade: '泥作', startsOn: '2026-12-15' }] })
      }
      if (method === 'DELETE') {
        return Promise.resolve(new Response(null, { status: 204 }))
      }
      return json(url.endsWith('/asked') ? { orders } : tile)
    }),
  )
  return calls
}

function renderOrders(onChanged = vi.fn()) {
  render(
    <MemoryRouter>
      <CaseMaterialOrders caseData={caseData} onChanged={onChanged} />
    </MemoryRouter>,
  )
  return onChanged
}

function openRow(row: HTMLElement) {
  fireEvent.click(within(row).getByRole('button', { expanded: false }))
}

describe('CaseMaterialOrders', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-19T02:00:00Z'))
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('is one line until something is ordered, and says in the form when home will remind', async () => {
    stubApi([])
    renderOrders()
    const add = await screen.findByRole('button', { name: '＋ 新增下訂' })
    expect(screen.getByRole('region', { name: '材料下訂' })).toHaveTextContent(/^材料下訂＋ 新增下訂$/)
    fireEvent.click(add)
    expect(screen.getByText(/首頁會提醒/)).toBeInTheDocument()
  })

  it('shows who was already asked and lets the designer take it back', async () => {
    const calls = stubApi([{ ...tile, crewStartsOn: '2026-12-25', expectedOn: '2026-12-28', warnings: ['late_for_crew'], askedOn: '2026-12-18' }])
    renderOrders()
    const row = (await screen.findByText('霧面灰地磚')).closest('li') as HTMLElement
    expect(within(row).getByText('12/18 問過')).toBeInTheDocument()
    expect(within(row).queryByRole('link', { name: 'LINE 問廠商：霧面灰地磚' })).toBeNull()
    openRow(row)
    fireEvent.click(within(row).getByRole('link', { name: 'LINE 問廠商：霧面灰地磚' }))
    await vi.waitFor(() => expect(calls.at(-1)).toMatchObject({ url: '/api/material-orders/asked', body: '{"orders":[{"id":1,"askedOn":"2026-12-19"}]}' }))
    await within(row).findByText('✓ 記下今天問過')
    pickFromRowMenu('取消「12/18 問過」', { within: row })
    await vi.waitFor(() => expect(calls.at(-1)).toMatchObject({ method: 'PUT', body: '{"orders":[{"id":1,"askedOn":""}]}' }))
  })

  it('shows warnings, the vendor LINE message and one-tap arrival', async () => {
    const calls = stubApi([tile, faucet])
    const onChanged = renderOrders()
    expect(await screen.findByRole('heading', { name: /材料下訂\s*1 項未到/ })).toBeInTheDocument()
    const row = screen.getByText('霧面灰地磚').closest('li') as HTMLElement
    expect(within(row).getByText('泥作 12/15（二）進場，已經晚 4 天')).toBeInTheDocument()
    const line = within(row).getByRole('link', { name: 'LINE 問廠商：霧面灰地磚' })
    expect(decodeURIComponent(line.getAttribute('href') ?? '')).toContain('大同建材您好，想確認「林宅」訂的 霧面灰地磚（40 箱） 預計到貨日。')
    openRow(row)
    fireEvent.click(within(row).getByRole('button', { name: '已到貨：霧面灰地磚' }))
    await vi.waitFor(() => expect(onChanged).toHaveBeenCalled())
    expect(calls.some((c) => c.method === 'POST' && c.url.endsWith('/material-orders/1/arrived'))).toBe(true)

    const arrivedRow = screen.getByText('龍頭').closest('li') as HTMLElement
    expect(within(arrivedRow).getByText(/^12\/18（五）到貨/)).toBeInTheDocument()
    expect(within(arrivedRow).queryByRole('link', { name: /LINE 問廠商/ })).toBeNull()
    openRow(arrivedRow)
    pickFromRowMenu('改回未到', { within: arrivedRow })
    await vi.waitFor(() => expect(calls.some((c) => c.url.endsWith('/material-orders/2/reopen'))).toBe(true))
  })

  it('fills in a missing arrival day from the closed row and keeps the row in place', async () => {
    const calls = stubApi([{ ...tile, expectedOn: '', crewStartsOn: '2027-01-08', warnings: [] }])
    const onChanged = renderOrders()
    const row = (await screen.findByText('霧面灰地磚')).closest('li') as HTMLElement
    fireEvent.click(within(row).getByRole('button', { name: '填到貨日：霧面灰地磚' }))
    expect(within(row).getByRole('link', { name: 'LINE 問廠商：霧面灰地磚' })).toBeInTheDocument()
    fireEvent.change(within(row).getByLabelText('預計到貨日'), { target: { value: '2027-01-05' } })
    await vi.waitFor(() => expect(onChanged).toHaveBeenCalled())
    const put = calls.find(({ method }) => method === 'PUT')
    expect(put?.url).toMatch(/material-orders\/1$/)
    expect(JSON.parse(put?.body ?? '{}')).toEqual({ item: '霧面灰地磚', vendor: '大同建材', note: '40 箱', trade: '泥作', orderedOn: '2026-12-15', expectedOn: '2027-01-05', selectionId: null })
    expect(calls.filter(({ url, method }) => method === 'GET' && url.endsWith('/material-orders'))).toHaveLength(1)
  })

  it('records an arrived order as a prefilled expense and shows the linked amount', async () => {
    const arrivedTile: MaterialOrder = { ...tile, id: 3, arrivedOn: '2026-12-18', warnings: [] }
    const recorded: MaterialOrder = { ...faucet, id: 4, item: '龍頭', expenseId: 9, expenseAmount: 3200 }
    const calls = stubApi([arrivedTile, recorded])
    const onChanged = renderOrders()
    const recordedRow = (await screen.findByText('龍頭')).closest('li') as HTMLElement
    expect(within(recordedRow).getByText('已記支出 NT$ 3,200')).toBeInTheDocument()
    expect(within(recordedRow).queryByRole('button', { name: /記成支出/ })).toBeNull()
    const row = screen.getByText('霧面灰地磚').closest('li') as HTMLElement
    fireEvent.click(within(row).getByRole('button', { name: '記成支出：霧面灰地磚' }))
    expect(await within(row).findByLabelText('付給誰')).toHaveValue('大同建材')
    expect(within(row).getByLabelText('工種（選填）')).toHaveValue('泥作')
    expect(within(row).getByLabelText('備註（選填）')).toHaveValue('霧面灰地磚（40 箱）')
    expect(within(row).getByLabelText('日期')).toHaveValue('2026-12-18')
    fireEvent.click(within(row).getByRole('button', { name: '還缺金額' }))
    expect(within(row).getByLabelText('金額（NT$）')).toHaveFocus()
    fireEvent.change(within(row).getByLabelText('金額（NT$）'), { target: { value: '18500' } })
    fireEvent.click(within(row).getByRole('button', { name: '記成支出' }))
    await vi.waitFor(() => expect(onChanged).toHaveBeenCalled())
    const posted = calls.find((c) => c.method === 'POST' && c.url.endsWith('/material-orders/3/expense'))
    expect(JSON.parse(posted?.body ?? '{}')).toMatchObject({ spentOn: '2026-12-18', payee: '大同建材', trade: '泥作', amount: 18500, note: '霧面灰地磚（40 箱）', paid: true, paidOn: '2026-12-18' })
  })

  it('adds an order prefilled from a confirmed selection and a trade quick pick', async () => {
    const calls = stubApi([])
    renderOrders()
    fireEvent.click(await screen.findByRole('button', { name: '＋ 新增下訂' }))
    const picker = await screen.findByRole('combobox', { name: '從已確認選材帶入（選填）' })
    expect(within(picker).getAllByRole('option')).toHaveLength(2)
    fireEvent.change(picker, { target: { value: '5' } })
    expect(screen.getByRole('textbox', { name: '品項' })).toHaveValue('壁磚 白色亮面')
    expect(screen.getByRole('textbox', { name: '數量／備註（選填）' })).toHaveValue('客浴')
    expect(screen.getByLabelText('下訂日')).toHaveValue('2026-12-19')
    fireEvent.click(screen.getByRole('button', { name: '泥作' }))
    fireEvent.change(screen.getByRole('textbox', { name: '廠商（選填）' }), { target: { value: '大同建材' } })
    fireEvent.change(screen.getByLabelText('預計到貨日（選填）'), { target: { value: '2026-12-24' } })
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    await vi.waitFor(() => expect(calls.some((c) => c.method === 'POST')).toBe(true))
    const created = calls.find((c) => c.method === 'POST')
    expect(created?.url).toMatch(/\/cases\/7\/material-orders$/)
    expect(JSON.parse(created?.body ?? '{}')).toEqual({
      item: '壁磚 白色亮面',
      vendor: '大同建材',
      note: '客浴',
      trade: '泥作',
      orderedOn: '2026-12-19',
      expectedOn: '2026-12-24',
      selectionId: 5,
    })
  })

  it('offers one LINE order per vendor for what was ordered from selections today, without the client name', async () => {
    const today: MaterialOrder = { ...tile, orderedOn: '2026-12-19', expectedOn: '', warnings: [], selectionId: 5, crewStartsOn: '2026-12-28', note: '客浴、40 箱' }
    stubApi([today, { ...today, id: 2, item: '門檻', note: '' }, { ...today, id: 3, item: '主燈', vendor: '' }, { ...tile, id: 4, item: '昨天訂的', selectionId: 6 }, { ...today, id: 5, item: '改選的磚', selectionState: 'reopened' }])
    renderOrders()
    const send = await screen.findByRole('group', { name: '傳給廠商下訂' })
    expect(within(send).getAllByRole('link')).toHaveLength(2)
    const text = decodeURIComponent(within(send).getByRole('link', { name: 'LINE 下訂：大同建材' }).getAttribute('href') ?? '')
    expect(text).toContain('大同建材您好，想訂下面的材料：\n1. 霧面灰地磚（客浴、40 箱），12/28（一）前要到\n2. 門檻，12/28（一）前要到\n送貨地點：台北市信義路 1 號')
    expect(text).not.toMatch(/林宅|主燈|昨天訂的|改選的磚|NT\$/)
  })

  it('says when the client changed or reopened the choice behind an order, also after it arrived', async () => {
    const calls = stubApi([{ ...tile, selectionId: 4, selectionState: 'changed', selectionNow: '白色亮面' }, { ...faucet, selectionId: 9, selectionState: 'reopened' }])
    renderOrders()
    expect(await screen.findByText('業主改選「白色亮面」，要跟廠商改單')).toBeInTheDocument()
    expect(screen.getByText('業主還在重選這項，先跟廠商說暫緩')).toBeInTheDocument()
    openRow(screen.getByText('霧面灰地磚').closest('li') as HTMLElement)
    pickFromRowMenu('編輯', { about: '霧面灰地磚' })
    fireEvent.change(await screen.findByRole('combobox', { name: /^對應的選材/ }), { target: { value: '5' } })
    expect(screen.getByRole('textbox', { name: '品項' })).toHaveValue('壁磚 白色亮面')
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    await vi.waitFor(() => expect(calls.some((c) => c.method === 'PUT')).toBe(true))
    expect(JSON.parse(calls.find((c) => c.method === 'PUT')?.body ?? '{}')).toMatchObject({ item: '壁磚 白色亮面', note: '40 箱', selectionId: 5 })
  })

  it('asks before deleting an order', async () => {
    const calls = stubApi([tile])
    renderOrders()
    openRow((await screen.findByText('霧面灰地磚')).closest('li') as HTMLElement)
    pickFromRowMenu('編輯')
    fireEvent.click(screen.getByRole('button', { name: '刪除' }))
    expect(calls.some((c) => c.method === 'DELETE')).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: '確定刪除「霧面灰地磚」' }))
    await vi.waitFor(() => expect(calls.some((c) => c.method === 'DELETE' && c.url.endsWith('/material-orders/1'))).toBe(true))
  })
})
