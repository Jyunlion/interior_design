import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ChangeOrder, ClientRequest } from '../../api/types.ts'
import CaseClientRequests from './CaseClientRequests.tsx'

const received: ClientRequest = {
  id: 3,
  caseId: 7,
  location: '主臥',
  description: '床頭兩側各加一組插座',
  requester: '王太太',
  status: 'received',
  reply: '',
  changeOrderId: null,
  createdAt: '2026-12-10T02:00:00Z',
  resolvedAt: null,
  photoIds: [5],
}

function json(body: unknown) {
  return Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }))
}

function renderRequests(orders: ChangeOrder[] = [], onChanged = vi.fn()) {
  return render(
    <MemoryRouter initialEntries={['/cases/7']}>
      <Routes>
        <Route path="/cases/:id" element={<CaseClientRequests caseId={7} clientName="王太太" orders={orders} onChanged={onChanged} />} />
        <Route path="/change-orders/:orderId" element={<p>變更單頁</p>} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('CaseClientRequests', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('renders nothing when the client has not asked for anything', async () => {
    const fetchMock = vi.fn(() => json([]))
    vi.stubGlobal('fetch', fetchMock)
    const { container } = renderRequests()
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled())
    expect(container).toBeEmptyDOMElement()
  })

  it('turns a request into a draft change order and opens it', async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).endsWith('/client-requests/3/convert')) {
        expect(init?.method).toBe('POST')
        return json({ ...received, status: 'converted', changeOrderId: 12 })
      }
      return json([received])
    })
    vi.stubGlobal('fetch', fetchMock)
    const onChanged = vi.fn()
    renderRequests([], onChanged)

    expect(await screen.findByText('床頭兩側各加一組插座')).toBeInTheDocument()
    expect(screen.getByText(/1 項待回覆/)).toBeInTheDocument()
    expect(screen.getByRole('img', { name: '業主附的照片' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '轉成變更單草稿' }))
    expect(await screen.findByText('變更單頁')).toBeInTheDocument()
    expect(onChanged).toHaveBeenCalledTimes(1)
  })

  it('declines with a reply the client will see', async () => {
    let declined = false
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).endsWith('/client-requests/3/decline')) {
        expect(JSON.parse(String(init?.body))).toEqual({ reply: '樑下高度不夠' })
        declined = true
        return json({ ...received, status: 'declined', reply: '樑下高度不夠' })
      }
      if (String(input).endsWith('/cases/7/progress-link')) {
        return json({ token: 'progress-token' })
      }
      return json([declined ? { ...received, status: 'declined', reply: '樑下高度不夠' } : received])
    })
    vi.stubGlobal('fetch', fetchMock)
    const onChanged = vi.fn()
    renderRequests([], onChanged)

    fireEvent.click(await screen.findByRole('button', { name: '回覆業主' }))
    fireEvent.click(screen.getByRole('button', { name: '送出回覆' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('請填寫給業主的回覆')
    fireEvent.change(screen.getByLabelText('回覆業主（會顯示在進度連結）'), { target: { value: '樑下高度不夠' } })
    fireEvent.click(screen.getByRole('button', { name: '送出回覆' }))
    expect(await screen.findByText('已回覆：樑下高度不夠')).toBeInTheDocument()
    expect(onChanged).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('button', { name: '轉成變更單草稿' })).not.toBeInTheDocument()
    const line = await screen.findByRole('link', { name: '傳到 LINE' })
    const text = decodeURIComponent(line.getAttribute('href') ?? '')
    expect(text).toContain('王太太您好，您提的「主臥」：樑下高度不夠')
    expect(text).toContain('/s/progress-token')
  })

  it('reopens a declined request', async () => {
    let reopened = false
    const declined = { ...received, status: 'declined', reply: '不做' } as ClientRequest
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).endsWith('/client-requests/3/reopen')) {
        expect(init?.method).toBe('POST')
        reopened = true
        return json(received)
      }
      return json([reopened ? received : declined])
    })
    vi.stubGlobal('fetch', fetchMock)
    const onChanged = vi.fn()
    renderRequests([], onChanged)

    expect(await screen.findByRole('button', { name: '傳回覆到 LINE' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '改回待回覆' }))
    expect(await screen.findByRole('button', { name: '轉成變更單草稿' })).toBeInTheDocument()
    expect(onChanged).toHaveBeenCalledTimes(1)
  })

  it('shows the change order outcome and offers a LINE message while it waits for sign-off', async () => {
    const converted = { ...received, status: 'converted', changeOrderId: 12 } as ClientRequest
    const approvedRequest = { ...received, id: 4, location: '玄關', status: 'converted', changeOrderId: 13 } as ClientRequest
    vi.stubGlobal('fetch', vi.fn(() => json([converted, approvedRequest])))
    const orders = [
      { id: 12, number: 2, status: 'sent', total: 3000, replyBy: '', shareToken: 'co-token' },
      { id: 13, number: 3, status: 'approved', total: 1000, replyBy: '', shareToken: 'co-done' },
    ] as ChangeOrder[]
    renderRequests(orders)

    expect(await screen.findByText('變更單 #2：等業主簽認')).toBeInTheDocument()
    expect(screen.getByText('變更單 #3：業主已同意')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: '傳 LINE 給業主' })).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: '傳 LINE 給業主' }))
    const line = screen.getByRole('link', { name: '傳到 LINE' })
    expect(decodeURIComponent(line.getAttribute('href') ?? '')).toContain('您提的「主臥」已整理成變更單 #2，追加 NT$ 3,000，請看連結簽認：')
  })

  it('answers a question from a quote link without offering a change order', async () => {
    const question = { ...received, location: '', description: '可以分四期付嗎？', photoIds: [], sourceKind: 'quote', sourceId: 4, sourceToken: 'quote-tok' } as ClientRequest
    let current = question
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      if (String(input).endsWith('/decline')) {
        current = { ...question, status: 'declined', reply: '可以' }
        return json(current)
      }
      return json([current])
    })
    vi.stubGlobal('fetch', fetchMock)
    renderRequests()
    expect(await screen.findByText('報價單的問題')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '轉成變更單草稿' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '回覆業主' }))
    fireEvent.change(screen.getByLabelText('回覆業主（會顯示在報價單連結）'), { target: { value: '可以' } })
    fireEvent.click(screen.getByRole('button', { name: '送出回覆' }))
    const line = await screen.findByRole('link', { name: /LINE/ })
    expect(decodeURIComponent(line.getAttribute('href') ?? '')).toContain('/s/quote-tok')
    expect(fetchMock.mock.calls.some(([input]) => String(input).includes('progress-link'))).toBe(false)
  })

  it('folds the questions answered before and keeps the open one in sight', async () => {
    vi.stubGlobal('fetch', vi.fn(() => json([received, { ...received, id: 4, description: '櫃子加高', status: 'declined', reply: '樑太低', photoIds: [] }])))
    renderRequests()
    expect((await screen.findByText('床頭兩側各加一組插座')).closest('details')).toBeNull()
    expect(screen.getByText('櫃子加高').closest('details')).not.toHaveAttribute('open')
    expect(screen.getByRole('heading', { name: '回覆過的提問' })).toBeInTheDocument()
  })
})
