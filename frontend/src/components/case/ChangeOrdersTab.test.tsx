import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Case, ChangeOrder } from '../../api/types.ts'
import ChangeOrdersTab from './ChangeOrdersTab.tsx'

const summary = { confirmedQuoteTotal: 100000, approvedChangeTotal: -5000, pendingChangeTotal: 8000, contractTotal: 95000 }
const caseData = { id: 7, name: '林宅', clientName: '林小姐', summary } as Case
const base = { caseId: 7, reason: '', items: [], photoIds: [], createdAt: '2020-01-01T02:00:00Z', sentAt: null, decidedAt: null, decidedBy: '', rejectReason: '', shareToken: '', extraDays: 0, replyDays: 0, replyBy: '' }
const orders = [
  { ...base, id: 3, number: 3, title: '鞋櫃加燈', status: 'draft', total: 3000 },
  { ...base, id: 2, number: 2, title: '防水做到頂', status: 'sent', total: 8000, sentAt: '2020-01-02T02:00:00Z', shareToken: 'co', photoIds: [11, 12] },
  { ...base, id: 1, number: 1, title: '取消架高地板', status: 'approved', total: -5000, decidedAt: '2020-01-02T02:00:00Z', decidedBy: '林小姐' },
] as unknown as ChangeOrder[]

function show(shownCase = caseData, sentAt: string | null = '2020-01-02T02:05:00Z', listed = orders) {
  const fetchMock = vi.fn((input: RequestInfo | URL) => {
    const url = String(input)
    const body = url.endsWith('/change-orders') ? listed : url.endsWith('/reminded') ? { ...orders[1], lastRemindedAt: new Date().toISOString(), remindCount: 1 } : url.endsWith('/link-states') ? [{ kind: 'change_order', targetId: 2, sentAt, openCount: 0 }] : []
    return Promise.resolve(new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } }))
  })
  vi.stubGlobal('fetch', fetchMock)
  render(<MemoryRouter><ChangeOrdersTab caseData={shownCase} /></MemoryRouter>)
}

describe('ChangeOrdersTab', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('shows how the contract got to today and who each order waits for', async () => {
    show()
    const yours = await screen.findByRole('region', { name: '換你處理' })
    expect(within(yours).getByRole('link', { name: '#3 鞋櫃加燈' })).toHaveAttribute('href', '/change-orders/3')
    const contract = screen.getByRole('region', { name: '目前合約' })
    expect(contract).toHaveTextContent(/NT\$ 95,000.*原報價 NT\$ 100,000.*已簽變更 −NT\$ 5,000.*等業主簽 \+NT\$ 8,000/)
    const signed = screen.getByRole('heading', { name: '業主已簽' }).closest('details')
    expect(signed).not.toHaveAttribute('open')
    expect(signed).toHaveTextContent('1 張・−NT$ 5,000')
  })

  it('reminds the client from the row and then steps back', async () => {
    show()
    const reminder = await screen.findByRole('link', { name: 'LINE 提醒業主：#2 防水做到頂' })
    expect(reminder).toHaveClass('button--line')
    expect(decodeURIComponent(reminder.getAttribute('href') ?? '')).toContain('變更單「#2 防水做到頂」')
    fireEvent.click(reminder)
    expect(await screen.findByText(/^上次提醒/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'LINE 提醒業主：#2 防水做到頂' })).toHaveClass('button--secondary')
  })

  it('says which declined order was already changed into which draft', async () => {
    const [draft, ...others] = orders
    const declined = { ...draft, id: 5, number: 5, title: '加燈帶', status: 'rejected', decidedAt: '2020-01-02T02:00:00Z', decidedBy: '林小姐', rejectReason: '太貴', revisedBy: { id: 3, number: 3, status: 'draft' } } as unknown as ChangeOrder
    show(caseData, null, [declined, { ...draft, revises: { id: 5, number: 5, status: 'rejected', rejectReason: '太貴' } }, ...others])
    expect(await screen.findByRole('region', { name: '換你處理' })).toHaveTextContent('改自業主退回的 #5')
    expect(screen.getByRole('heading', { name: '業主退回' }).closest('details')).toHaveTextContent('退回：太貴已改成 #3（草稿，還沒傳）')
  })

  it('says an order was never sent and leads to sending it', async () => {
    show(caseData, null)
    expect(await screen.findByRole('link', { name: '去傳給業主：#2 防水做到頂' })).toHaveAttribute('href', '/change-orders/2')
    expect(screen.getByText('還沒傳給業主')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'LINE 提醒業主：#2 防水做到頂' })).toBeNull()
  })

  it('keeps what a crew asked extra money for until she opens a change order or says no', async () => {
    const issue = { id: 4, trade: '水電', crewName: '阿明', reporter: '阿明', description: '排水管爛掉，追加 6000', status: 'handled', changeOrderId: null, asksExtra: true, extraTotal: 6000, photoIds: [5] }
    const posts: string[] = []
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (init?.method === 'POST') {
        posts.push(url)
        return Promise.resolve(new Response(JSON.stringify({ ...issue, changeOrderId: url.endsWith('/change-order') ? 31 : null }), { headers: { 'Content-Type': 'application/json' } }))
      }
      const listed = url.endsWith('/crew-issues') ? [issue, { ...issue, id: 5, description: '磁磚追加 900' }, { ...issue, id: 6, changeOrderId: 3 }, { ...issue, id: 7, extraDeclined: true }] : []
      return Promise.resolve(new Response(JSON.stringify(listed), { headers: { 'Content-Type': 'application/json' } }))
    }))
    render(
      <MemoryRouter>
        <Routes>
          <Route path="/" element={<ChangeOrdersTab caseData={caseData} />} />
          <Route path="/change-orders/31" element={<p>變更單草稿</p>} />
        </Routes>
      </MemoryRouter>,
    )
    const yours = await screen.findByRole('region', { name: '換你處理' })
    expect(within(yours).getByRole('heading')).toHaveTextContent('換你處理 2 件')
    expect(within(yours).getAllByText(/^阿明要加 NT/)).toHaveLength(2)
    expect(screen.queryByText('還沒有變更單')).toBeNull()
    fireEvent.click(within(yours).getByRole('button', { name: '不用開：水電 磁磚追加 900' }))
    await vi.waitFor(() => expect(within(yours).getAllByRole('listitem')).toHaveLength(1))
    fireEvent.click(within(yours).getByRole('button', { name: '開變更單：水電 排水管爛掉，追加 6000' }))
    expect(await screen.findByText('變更單草稿')).toBeInTheDocument()
    expect(posts).toEqual(['/api/crew-issues/5/decline-extra', '/api/crew-issues/4/change-order'])
  })

  it('keeps a signed order in her turn until the schedule follows the added days', async () => {
    show({ ...caseData, summary: { ...caseData.summary, changeOrdersToShift: [1] } })
    const yours = await screen.findByRole('region', { name: '換你處理' })
    expect(within(yours).getByRole('link', { name: '去順延：#1 取消架高地板' })).toHaveAttribute('href', '/change-orders/1')
    expect(within(yours).getByText(/排程還沒順延/)).toBeInTheDocument()
  })

  it('does not chase the client of an archived case', async () => {
    show({ ...caseData, archivedAt: '2026-12-01T00:00:00Z' })
    await screen.findByRole('region', { name: '等業主簽' })
    expect(screen.queryByRole('link', { name: /提醒業主/ })).toBeNull()
  })
})
