import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ClientRequest } from '../../api/types.ts'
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

function renderRequests() {
  return render(
    <MemoryRouter initialEntries={['/cases/7']}>
      <Routes>
        <Route path="/cases/:id" element={<CaseClientRequests caseId={7} />} />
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
    renderRequests()

    expect(await screen.findByText('床頭兩側各加一組插座')).toBeInTheDocument()
    expect(screen.getByText(/1 項待回覆/)).toBeInTheDocument()
    expect(screen.getByRole('img', { name: '業主附的照片' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '轉成變更單草稿' }))
    expect(await screen.findByText('變更單頁')).toBeInTheDocument()
  })

  it('declines with a reply the client will see', async () => {
    let declined = false
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).endsWith('/client-requests/3/decline')) {
        expect(JSON.parse(String(init?.body))).toEqual({ reply: '樑下高度不夠' })
        declined = true
        return json({ ...received, status: 'declined', reply: '樑下高度不夠' })
      }
      return json([declined ? { ...received, status: 'declined', reply: '樑下高度不夠' } : received])
    })
    vi.stubGlobal('fetch', fetchMock)
    renderRequests()

    fireEvent.click(await screen.findByRole('button', { name: '不處理' }))
    fireEvent.click(screen.getByRole('button', { name: '送出回覆' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('請填寫給業主的回覆')
    fireEvent.change(screen.getByLabelText('回覆業主（會顯示在進度連結）'), { target: { value: '樑下高度不夠' } })
    fireEvent.click(screen.getByRole('button', { name: '送出回覆' }))
    expect(await screen.findByText('已回覆：樑下高度不夠')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '轉成變更單草稿' })).not.toBeInTheDocument()
  })
})
