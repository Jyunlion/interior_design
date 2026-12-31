import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { forgetTargetMargin } from '../lib/targetMargin.ts'
import ChangeOrderPage from './ChangeOrderPage.tsx'
import { completeStudio } from '../test/studio.ts'
import { settleEffects } from '../test/settle.ts'
import { printedText } from '../test/printed.ts'

const saved = {
  id: 9,
  caseId: 7,
  number: 1,
  title: '更換給水管',
  reason: '',
  status: 'draft',
  total: 0,
  items: [],
  photoIds: [],
  shareToken: '',
  decidedBy: '',
  decidedAt: null,
  rejectReason: '',
  createdAt: '2026-12-10T02:00:00Z',
  signed: false,
  extraDays: 0,
  replyDays: 0,
  replyBy: '',
}

function respond(body: unknown, status = 200) {
  return Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }))
}

function renderNew() {
  return render(
    <MemoryRouter initialEntries={['/cases/7/change-orders/new']}>
      <Routes>
        <Route path="/cases/:caseId/change-orders/new" element={<ChangeOrderPage />} />
        <Route path="/change-orders/:orderId" element={<ChangeOrderPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('ChangeOrderPage new order draft', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
    forgetTargetMargin()
  })

  it('opens on the postponed items and adds the ticked ones', async () => {
    const later = { key: 'k1', item: { trade: '木作', name: '主臥衣櫃', unit: '尺', quantityMilli: 10000, unitPrice: 9200, brandModel: '', note: '', space: '主臥', amount: 92000 }, amount: 92000, taxRate: 5, postponedAt: '2026-12-26T03:00:00Z' }
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => respond(String(input).endsWith('/later-items') ? { items: [later, { ...later, key: 'k2', item: { ...later.item, name: '次臥衣櫃' }, used: { kind: 'change_order', id: 3, number: 1, caseId: 7, caseName: '王宅' } }], earlier: [] } : String(input).endsWith('/cases/7') ? { id: 7, name: '王宅', clientName: '' } : [])))
    render(
      <MemoryRouter initialEntries={['/cases/7/change-orders/new?add=later']}>
        <Routes>
          <Route path="/cases/:caseId/change-orders/new" element={<ChangeOrderPage />} />
        </Routes>
      </MemoryRouter>,
    )
    fireEvent.click(await screen.findByRole('checkbox', { name: /主臥衣櫃/ }))
    expect(screen.queryByRole('checkbox', { name: /次臥衣櫃/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '加入 1 項' }))
    fireEvent.click(await screen.findByRole('button', { name: '完成（1）' }))
    expect(screen.getByLabelText(/^為什麼要改/)).toHaveValue('加做之前延後的項目')
    expect(screen.getAllByText('NT$ 92,000').length).toBeGreaterThan(0)
  })

  it('fills the cost with what the crew named and leaves the price for the designer', async () => {
    const asked = { ...saved, title: '水管爛掉，要兩工', crewAsked: { trade: '水電', amount: 3500, unit: '工', quantityMilli: 2000 } }
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => respond(String(input).endsWith('/change-orders/9') ? asked : String(input).endsWith('/cases/7') ? { id: 7, name: '王宅', clientName: '' } : [])))
    render(
      <MemoryRouter initialEntries={['/change-orders/9']}>
        <Routes>
          <Route path="/change-orders/:orderId" element={<ChangeOrderPage />} />
        </Routes>
      </MemoryRouter>,
    )
    expect(await screen.findByText(/成本填了師傅報的 NT\$\s3,500／工/)).toHaveTextContent('只有你')
    fireEvent.click(screen.getByRole('button', { name: /水管爛掉，要兩工/ }))
    expect(screen.getByText(/^成本 NT\$\s3,500$/)).toBeInTheDocument()
    expect(screen.getByLabelText('單價（元）')).toHaveValue('')
    expect(screen.getByLabelText('數量')).toHaveValue('2')
  })

  it('restores what was typed on a draft made from a crew report after the page was closed, until it is saved or given up', async () => {
    const asked = { ...saved, title: '水管爛掉', crewAsked: { trade: '水電', amount: 3500, unit: '工', quantityMilli: 2000 } }
    let stored: object = asked
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'PUT') {
        const body = JSON.parse(String(init.body))
        stored = { ...saved, ...body, items: body.items.map((item: object) => ({ ...item, amount: 12000 })), total: 12000 }
      }
      return respond(String(input).endsWith('/change-orders/9') ? stored : String(input).endsWith('/cases/7') ? { id: 7, name: '王宅', clientName: '' } : [])
    }))
    const open = () => render(
      <MemoryRouter initialEntries={['/change-orders/9']}>
        <Routes>
          <Route path="/change-orders/:orderId" element={<ChangeOrderPage />} />
        </Routes>
      </MemoryRouter>,
    )
    const type = async () => {
      fireEvent.click(await screen.findByRole('button', { name: /水管爛掉/ }))
      fireEvent.change(screen.getByLabelText('單價（元）'), { target: { value: '6000' } })
    }
    let page = open()
    await screen.findByRole('button', { name: /水管爛掉/ })
    expect(localStorage.getItem('changeOrderEdit:9')).toBeNull()
    await type()
    page.unmount()

    page = open()
    expect(await screen.findByText(/^已還原 .+ 還沒儲存的修改。$/)).toBeInTheDocument()
    expect(screen.getByText('淨額')).toHaveTextContent('NT$ 12,000')
    fireEvent.click(screen.getByRole('button', { name: '放棄修改' }))
    fireEvent.click(screen.getByRole('button', { name: '確定放棄修改' }))
    expect(screen.getByText('淨額')).toHaveTextContent('NT$ 0')
    await type()
    page.unmount()

    page = open()
    expect(await screen.findByText(/^已還原/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    expect(await screen.findByText('已儲存')).toBeInTheDocument()
    expect(screen.queryByText(/^已還原/)).toBeNull()
    await waitFor(() => expect(localStorage.getItem('changeOrderEdit:9')).toBeNull())
    page.unmount()

    localStorage.setItem('changeOrderEdit:9', JSON.stringify({ title: '舊的', reason: '', drafts: [], photoIds: [], basis: 'an older version', savedAt: '2026-12-09T08:00:00Z' }))
    open()
    expect(await screen.findByLabelText(/^為什麼要改/)).toHaveValue('水管爛掉')
    expect(screen.queryByText(/^已還原/)).toBeNull()
  })

  it('asks for the photo first, then one sentence of why, then the items, and saves without a photo', async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => respond(init?.method === 'POST' || String(input).endsWith('/change-orders/9') ? saved : String(input).endsWith('/cases/7') ? { id: 7, name: '王宅', clientName: '' } : []))
    vi.stubGlobal('fetch', fetchMock)
    renderNew()
    const camera = screen.getByLabelText('拍照')
    const why = screen.getByLabelText(/^為什麼要改/)
    const name = screen.getByLabelText('項目名稱')
    expect(camera).toHaveAttribute('capture', 'environment')
    expect(camera.compareDocumentPosition(why)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    expect(why.compareDocumentPosition(name)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    expect(screen.queryByLabelText('補充說明')).toBeNull()

    fireEvent.change(name, { target: { value: '更換給水管' } })
    fireEvent.change(screen.getByLabelText('單價（元）'), { target: { value: '12000' } })
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    expect(await screen.findByText('請寫一句為什麼要改')).toBeInTheDocument()
    expect(why).toHaveFocus()

    fireEvent.change(why, { target: { value: '給水管老舊' } })
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    await waitFor(() => expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(true))
    const post = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST')
    expect(JSON.parse(String(post?.[1]?.body))).toMatchObject({ title: '給水管老舊', reason: '', photoIds: [] })
  })

  it('opens a draft made from a client request with its photo and its explanation showing', async () => {
    const asked = { ...saved, title: '插座移位', reason: '業主想把插座往左移', photoIds: [41] }
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => respond(String(input).endsWith('/change-orders/9') ? asked : String(input).endsWith('/cases/7') ? { id: 7, name: '王宅', clientName: '' } : [])))
    render(
      <MemoryRouter initialEntries={['/change-orders/9']}>
        <Routes>
          <Route path="/change-orders/:orderId" element={<ChangeOrderPage />} />
        </Routes>
      </MemoryRouter>,
    )
    expect(await screen.findByLabelText('補充說明')).toHaveValue('業主想把插座往左移')
    expect(screen.getByLabelText(/^為什麼要改/)).toHaveValue('插座移位')
    expect(within(screen.getByRole('region', { name: '現場照片' })).getByRole('button', { name: /移除/ })).toBeInTheDocument()
    expect(screen.queryByText('從相簿選')).toBeNull()
  })

  it('restores an unsaved new change order after leaving the page', () => {
    vi.stubGlobal('fetch', vi.fn(() => respond({ id: 7, name: '王宅', clientName: '' })))
    const first = renderNew()
    fireEvent.change(screen.getByLabelText(/^為什麼要改/), { target: { value: '更換給水管' } })
    first.unmount()

    renderNew()
    expect(screen.getByDisplayValue('更換給水管')).toBeTruthy()
    expect(screen.getByText(/還沒儲存的變更單/)).toBeTruthy()
  })

  it('links a draft made from selections back to them', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input)
        if (url.endsWith('/change-orders/9')) {
          return respond(saved)
        }
        if (url.endsWith('/selections')) {
          return respond([{ id: 1, location: '客廳', item: '地板', changeOrderId: 9 }, { id: 2, location: '客浴', item: '地磚', changeOrderId: 4 }])
        }
        return respond(/client-requests|measurements|link-states/.test(url) ? [] : { id: 7, name: '王宅', clientName: '' })
      }),
    )
    render(
      <MemoryRouter initialEntries={['/change-orders/9']}>
        <Routes>
          <Route path="/change-orders/:orderId" element={<ChangeOrderPage />} />
        </Routes>
      </MemoryRouter>,
    )
    expect(await screen.findByRole('link', { name: '客廳・地板' })).toHaveAttribute('href', '/cases/7?tab=selections#selection-1')
  })

  it('keeps the link when the price line is renamed, and releases it when the line is removed', async () => {
    const line = (selectionId: number, name: string, unitPrice: number) => ({ trade: '', name, unit: '式', quantityMilli: 1000, unitPrice, brandModel: '', note: '', selectionId, amount: unitPrice })
    const order = { ...saved, total: 15000, items: [line(1, '廚房 檯面 選材價差', 12000), line(2, '客廳 地板 選材價差', 3000)] }
    const puts: { items: { name: string; selectionId?: number }[] }[] = []
    let deleted = 0
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (url.endsWith('/change-orders/9')) {
          if (init?.method === 'DELETE') {
            deleted += 1
            return Promise.resolve(new Response(null, { status: 204 }))
          }
          if (init?.method === 'PUT') {
            puts.push(JSON.parse(String(init.body)))
            return respond({ ...order, items: puts.at(-1)!.items.map((item) => ({ ...item, amount: 0 })) })
          }
          return respond(order)
        }
        if (url.endsWith('/selections')) {
          const billed = puts.at(-1)?.items.map((item) => item.selectionId) ?? [1, 2]
          return respond([{ id: 1, location: '廚房', item: '檯面' }, { id: 2, location: '客廳', item: '地板' }].map((s) => ({ ...s, changeOrderId: billed.includes(s.id) ? 9 : undefined })))
        }
        if (url.endsWith('/selection-take-backs')) {
          return respond([{ id: 1, changeOrderId: 9, location: '客浴', item: '龍頭' }, { id: 2, changeOrderId: 3, location: '主臥', item: '窗簾' }])
        }
        return respond(/client-requests|measurements|link-states|catalog/.test(url) ? [] : { id: 7, name: '王宅', clientName: '' })
      }),
    )
    render(
      <MemoryRouter initialEntries={['/change-orders/9']}>
        <Routes>
          <Route path="/change-orders/:orderId" element={<ChangeOrderPage />} />
          <Route path="/cases/:caseId" element={<p>案件頁</p>} />
        </Routes>
      </MemoryRouter>,
    )
    expect(await screen.findByRole('link', { name: '廚房・檯面、客廳・地板' })).toBeTruthy()
    expect(await screen.findByText(/業主收回了「客浴・龍頭」的確認/)).not.toHaveTextContent('窗簾')
    fireEvent.click(screen.getByRole('button', { name: /廚房 檯面 選材價差/ }))
    fireEvent.change(screen.getByLabelText('項目名稱'), { target: { value: '石英石檯面' } })
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    expect(await screen.findByText('已儲存')).toBeTruthy()
    expect(puts[0].items.map(({ name, selectionId }) => [name, selectionId])).toEqual([['石英石檯面', 1], ['客廳 地板 選材價差', 2]])

    fireEvent.click(screen.getByRole('button', { name: '第 1 項其他動作' }))
    fireEvent.click(screen.getByRole('menuitem', { name: /刪除/ }))
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    expect(await screen.findByText('已儲存，拿掉的價差已放回選材頁')).toBeTruthy()
    expect(await screen.findByRole('link', { name: '客廳・地板' })).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: '刪除這張草稿' }))
    const asked = screen.getByRole('alertdialog', { name: '刪除變更單 #1' })
    expect(asked).toHaveTextContent('「客廳・地板」的價差會放回選材頁')
    expect(deleted).toBe(0)
    fireEvent.click(within(asked).getByRole('button', { name: '確定刪除' }))
    expect(await screen.findByText('案件頁')).toBeTruthy()
    expect(deleted).toBe(1)
  })

  const pickedLine = (name: string, selectionId: number) => ({ trade: '', name, unit: '式', quantityMilli: 1000, unitPrice: 3000, brandModel: '', note: '', amount: 3000, selectionId })
  const selection = (id: number, item: string, status: string, changeOrderId: number | null) => ({ id, location: '廚房', item, spec: '石英石', status, changeOrderId, photoIds: [] })

  function openDraftWhileTheClientTakesBack(refusal: number, selections: object[]) {
    const order = { ...saved, title: '選材價差', reason: '業主確認的選材和原報價有價差：\n廚房 檯面：石英石', total: 6000, items: [pickedLine('廚房 檯面', 1), pickedLine('廚房 水槽', 2)] }
    const writes: { method: string; url: string; body: { title: string; reason: string; items: { name: string; selectionId?: number }[] } }[] = []
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (init?.method === 'PUT' || init?.method === 'POST') {
        const body = JSON.parse(String(init.body))
        writes.push({ method: init.method, url, body })
        const refused = writes.length === 1
        return respond(refused ? { error: 'x', message: '沒有儲存' } : { ...order, ...body, id: init.method === 'POST' ? 12 : 9, number: 2 }, refused ? refusal : 200)
      }
      if (url.endsWith('/change-orders/9')) {
        return respond(order)
      }
      if (url.endsWith('/selections')) {
        return respond(selections)
      }
      return respond(/client-requests|measurements|link-states|catalog|take-backs/.test(url) ? [] : { id: 7, name: '王宅', clientName: '' })
    }))
    render(
      <MemoryRouter initialEntries={['/change-orders/9']}>
        <Routes>
          <Route path="/change-orders/:orderId" element={<ChangeOrderPage />} />
        </Routes>
      </MemoryRouter>,
    )
    return writes
  }

  it('saves what was typed as a new draft after the client take back deleted this one', async () => {
    const writes = openDraftWhileTheClientTakesBack(404, [selection(1, '檯面', 'draft', null), selection(2, '水槽', 'draft', null)])
    fireEvent.change(await screen.findByLabelText(/^為什麼要改/), { target: { value: '廚房追加' } })
    fireEvent.change(screen.getByLabelText('補充說明'), { target: { value: '業主確認的選材和原報價有價差：\n廚房 檯面：石英石\n牆面要補平' } })
    fireEvent.click(screen.getByRole('button', { name: /廚房 水槽/ }))
    fireEvent.change(screen.getByLabelText('項目名稱'), { target: { value: '水槽開孔' } })
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    const offer = await screen.findByRole('alert')
    expect(offer).toHaveTextContent('你打的內容都還在這一頁')
    expect(offer).toHaveTextContent('「廚房・檯面」、「廚房・水槽」業主已收回')
    expect(offer).toHaveTextContent('你改過的「水槽開孔」會留著')
    expect(screen.getByLabelText(/^為什麼要改/)).toHaveValue('廚房追加')
    fireEvent.click(within(offer).getByRole('button', { name: '存成新的草稿' }))
    expect(await screen.findByText('已存成新的草稿')).toBeInTheDocument()
    expect(writes[1]).toMatchObject({ method: 'POST', url: '/api/cases/7/change-orders', body: { title: '廚房追加', reason: '業主確認的選材和原報價有價差：\n牆面要補平' } })
    expect(writes[1].body.items.map(({ name, selectionId }) => [name, selectionId])).toEqual([['水槽開孔', undefined]])
    expect(screen.queryByText(/你打的內容都還在/)).toBeNull()
    expect(screen.getByRole('heading', { name: '變更單 #2' })).toBeInTheDocument()
  })

  it('saves what was typed without the one line the client took back', async () => {
    const writes = openDraftWhileTheClientTakesBack(409, [selection(1, '檯面', 'draft', null), selection(2, '水槽', 'confirmed', 9)])
    fireEvent.change(await screen.findByLabelText(/^為什麼要改/), { target: { value: '廚房追加' } })
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    fireEvent.click(await screen.findByRole('button', { name: '留著我打的，再存一次' }))
    await waitFor(() => expect(writes).toHaveLength(2))
    expect(writes[1]).toMatchObject({ method: 'PUT', body: { title: '廚房追加', items: [{ name: '廚房 水槽', selectionId: 2 }] } })
    expect(writes[1].body.items).toHaveLength(1)
  })

  it('shows any other refusal as it is', async () => {
    openDraftWhileTheClientTakesBack(409, [selection(1, '檯面', 'confirmed', 9), selection(2, '水槽', 'confirmed', 9)])
    fireEvent.click(await screen.findByRole('button', { name: '儲存' }))
    expect(await screen.findByText('沒有儲存')).toBeInTheDocument()
    expect(screen.queryByText(/你打的內容都還在/)).toBeNull()
  })

  it('asks for no billing preview of a draft while it is being deleted', async () => {
    const asked: string[] = []
    let finishDelete = () => undefined as void
    const order = { id: 9, caseId: 7, number: 1, title: '地板價差', reason: '', status: 'draft', items: [{ trade: '木作', name: '地板', unit: '式', quantityMilli: 1000, unitPrice: 3000, brandModel: '', note: '', amount: 3000 }], total: 3000, subtotal: 3000, tax: 0, taxRate: 0, photoIds: [], extraDays: 0, replyDays: 0, createdAt: '' }
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.includes('/change-order-billing-preview')) {
        asked.push(url)
        return respond({})
      }
      if (url.endsWith('/change-orders/9')) {
        return init?.method === 'DELETE' ? new Promise<Response>((resolve) => { finishDelete = () => resolve(new Response(null, { status: 204 })) }) : respond(order)
      }
      return respond(/client-requests|measurements|link-states|catalog|selections|take-backs/.test(url) ? [] : { id: 7, name: '王宅', clientName: '' })
    }))
    render(
      <MemoryRouter initialEntries={['/change-orders/9']}>
        <Routes>
          <Route path="/change-orders/:orderId" element={<ChangeOrderPage />} />
          <Route path="/cases/:caseId" element={<p>案件頁</p>} />
        </Routes>
      </MemoryRouter>,
    )
    fireEvent.click(await screen.findByRole('button', { name: '刪除這張草稿' }))
    fireEvent.click(await screen.findByRole('button', { name: '確定刪除' }))
    await new Promise((resolve) => setTimeout(resolve, 600))
    expect(asked).toEqual([])
    finishDelete()
    expect(await screen.findByText('案件頁')).toBeTruthy()
  })

  it('previews which billing period the draft total lands in', async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes('/change-order-billing-preview')) {
        return respond({ billing: { merged: false, periods: [{ number: 2, name: '第 2 期' }] } })
      }
      return respond(url.endsWith('/client-requests') || url.endsWith('/measurements') ? [] : { id: 7, name: '王宅', clientName: '' })
    })
    vi.stubGlobal('fetch', fetchMock)
    const item = { key: 'x', trade: '水電', name: '給水管', unit: '式', quantity: '1', unitPrice: '12000', brandModel: '', note: '', deduction: false }
    localStorage.setItem('changeOrderDraft:7', JSON.stringify({ title: '更換給水管', reason: '', drafts: [item], photoIds: [], savedAt: '2026-12-09T08:00:00Z' }))
    renderNew()

    expect(await screen.findByText('同意後這筆追加會併入工程款第 2 期請款')).toBeTruthy()
    const previewUrl = fetchMock.mock.calls.map(([input]) => String(input)).find((url) => url.includes('/change-order-billing-preview'))
    expect(previewUrl).toContain('/cases/7/change-order-billing-preview?amount=12000')
    expect(previewUrl).not.toContain('changeOrderId')
  })

  it('asks before the client reads an amount written in the reason', async () => {
    const sentPaths: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (init?.method === 'POST') {
          sentPaths.push(url)
          return respond({ ...saved, status: 'sent', shareToken: 'tok' }, 201)
        }
        if (url.endsWith('/studio')) {
          return respond(completeStudio)
        }
        return respond(url.endsWith('/cases/7') ? { id: 7, name: '王宅', clientName: '王太太' } : [])
      }),
    )
    const item = { key: 'x', trade: '水電', name: '給水管', unit: '式', quantity: '1', unitPrice: '9000', brandModel: '', note: '', deduction: false }
    localStorage.setItem('changeOrderDraft:7', JSON.stringify({ title: '更換給水管', reason: '排水管爛掉，追加 6000 元，可以做嗎？', drafts: [item], photoIds: [], savedAt: '2026-12-09T08:00:00Z' }))
    renderNew()
    const warning = screen.getByRole('group', { name: '業主會讀到的金額' })
    expect(warning).toHaveTextContent('追加 6000 元')
    fireEvent.click(screen.getByRole('button', { name: '送給業主簽認' }))
    expect(warning).toHaveFocus()
    await settleEffects()
    expect(sentPaths).toEqual([])

    fireEvent.click(within(warning).getByRole('button', { name: '刪掉這句' }))
    expect(screen.getByLabelText('補充說明')).toHaveValue('排水管爛掉')
    expect(warning).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '送給業主簽認' }))
    expect(await screen.findByRole('region', { name: '業主連結' })).toBeInTheDocument()
  })

  it('shows how signing the draft moves the budget gap, and nothing without a budget', async () => {
    const contract = { contractTotal: 980_000, taxRate: 0 }
    let budget = 1_000_000
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input)
        if (url.includes('/change-order-billing-preview')) {
          return respond({ billing: null })
        }
        return respond(url.endsWith('/client-requests') || url.endsWith('/measurements') ? [] : { id: 7, name: '王宅', clientName: '', budget, summary: contract })
      }),
    )
    const item = { key: 'x', trade: '木作', name: '書櫃', unit: '式', quantity: '1', unitPrice: '52500', brandModel: '', note: '', deduction: false }
    localStorage.setItem('changeOrderDraft:7', JSON.stringify({ title: '加做書櫃', reason: '', drafts: [item], photoIds: [], savedAt: '2026-12-09T08:00:00Z' }))
    const first = renderNew()

    const line = await screen.findByText('簽了之後：超出預算 NT$ 32,500（3.3%）')
    expect(line).toHaveAttribute('data-state', 'slightlyOver')
    first.unmount()

    budget = 0
    renderNew()
    await screen.findByDisplayValue('加做書櫃')
    await settleEffects()
    expect(screen.queryByText(/簽了之後/)).not.toBeInTheDocument()
  })

  it('previews the billing period on a draft converted from a client request once a price is entered', async () => {
    const converted = { ...saved, title: '主臥加一組插座', reason: '業主從進度連結提出：主臥想加插座' }
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes('/change-order-billing-preview')) {
        return respond({ billing: { merged: false, periods: [{ number: 3, name: '第 3 期' }] } })
      }
      if (url.endsWith('/client-requests') || url.endsWith('/measurements') || url.endsWith('/link-states')) {
        return respond([])
      }
      return respond(url.includes('/change-orders/') ? converted : { id: 7, name: '王宅', clientName: '' })
    })
    vi.stubGlobal('fetch', fetchMock)
    render(
      <MemoryRouter initialEntries={['/change-orders/9']}>
        <Routes>
          <Route path="/change-orders/:orderId" element={<ChangeOrderPage />} />
        </Routes>
      </MemoryRouter>,
    )

    await screen.findByDisplayValue('主臥加一組插座')
    expect(fetchMock.mock.calls.some(([input]) => String(input).includes('/change-order-billing-preview'))).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: '＋ 加項目' }))
    fireEvent.click(screen.getByRole('button', { name: '空白項目' }))
    fireEvent.change(screen.getByLabelText('項目名稱'), { target: { value: '插座' } })
    fireEvent.change(screen.getByLabelText('單價（元）'), { target: { value: '1500' } })

    expect(await screen.findByText('同意後這筆追加會併入工程款第 3 期請款')).toBeInTheDocument()
    const previewUrl = fetchMock.mock.calls.map(([input]) => String(input)).find((url) => url.includes('/change-order-billing-preview'))
    expect(previewUrl).toContain('/cases/7/change-order-billing-preview?amount=1500')
    expect(previewUrl).toContain('changeOrderId=9')
  })

  it('clears the draft once the change order is created', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'POST') {
          return respond(saved, 201)
        }
        return respond(String(input).endsWith('/client-requests') ? [] : String(input).includes('/change-orders/') ? saved : { id: 7, name: '王宅', clientName: '' })
      }),
    )
    const item = { key: 'x', trade: '水電', name: '給水管', unit: '式', quantity: '1', unitPrice: '12000', brandModel: '', note: '', deduction: false }
    localStorage.setItem(
      'changeOrderDraft:7',
      JSON.stringify({ title: '更換給水管', reason: '', drafts: [item], photoIds: [], savedAt: '2026-12-09T08:00:00Z' }),
    )
    renderNew()
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    await screen.findByText('已儲存')
    await waitFor(() => expect(localStorage.getItem('changeOrderDraft:7')).toBeNull())
  })

  it('sends the extra days and keeps them in the local draft', async () => {
    const bodies: unknown[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'POST') {
          bodies.push(JSON.parse(String(init.body)))
          return respond({ ...saved, extraDays: 7 }, 201)
        }
        if (String(input).endsWith('/client-requests')) {
          return respond([])
        }
        return respond(String(input).includes('/change-orders/') ? { ...saved, extraDays: 7 } : { id: 7, name: '王宅', clientName: '' })
      }),
    )
    const item = { key: 'x', trade: '泥作', name: '壁磚', unit: '坪', quantity: '2', unitPrice: '4500', brandModel: '', note: '', deduction: false }
    localStorage.setItem(
      'changeOrderDraft:7',
      JSON.stringify({ title: '追加壁磚', reason: '', drafts: [item], photoIds: [], extraDays: '7', savedAt: '2026-12-09T08:00:00Z' }),
    )
    renderNew()
    expect(screen.getByLabelText('工期增加（天）')).toHaveValue('7')
    fireEvent.change(screen.getByLabelText('工期增加（天）'), { target: { value: '400' } })
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    expect(await screen.findByText('工期增加天數請填 0 到 365 的整數')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('工期增加（天）'), { target: { value: '7' } })
    fireEvent.change(screen.getByLabelText('請業主回覆期限'), { target: { value: '3' } })
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    await screen.findByText('已儲存')
    expect(bodies[0]).toMatchObject({ title: '追加壁磚', extraDays: 7, replyDays: 3 })
  })

  it('blocks saving while an item has no price and points to it', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => respond(String(input).endsWith('/client-requests') ? [] : { id: 7, name: '王宅', clientName: '' })),
    )
    const item = { key: 'x', trade: '保護', name: '地面保護工程', unit: '坪', quantity: '20', unitPrice: '', brandModel: '', note: '', deduction: false }
    localStorage.setItem('changeOrderDraft:7', JSON.stringify({ title: '追加保護', reason: '', drafts: [item], photoIds: [], extraDays: '', savedAt: '2026-12-09T08:00:00Z' }))
    renderNew()
    expect(screen.getByRole('button', { name: /還有 1 項未填單價/ })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    expect(await screen.findByText('還有 1 項未填單價：第 1 項「地面保護工程」。填好單價才能儲存或送出。')).toBeInTheDocument()
    expect(screen.getByLabelText('單價（元）')).toHaveFocus()
    expect(vi.mocked(fetch).mock.calls.some(([, init]) => init?.method === 'POST')).toBe(false)
  })

  it('drops an untouched blank row on save and opens an unnamed priced row at its name', async () => {
    const bodies: { items: unknown[] }[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'POST') {
          bodies.push(JSON.parse(String(init.body)) as { items: unknown[] })
          return respond(saved, 201)
        }
        return respond(String(input).endsWith('/client-requests') ? [] : String(input).includes('/change-orders/') ? saved : { id: 7, name: '王宅', clientName: '' })
      }),
    )
    const blank = { key: 'a', trade: '', name: '', unit: '式', quantity: '1', unitPrice: '', brandModel: '', note: '', deduction: false }
    const pipe = { ...blank, key: 'b', trade: '水電', name: '給水管', unitPrice: '12000' }
    const nameless = { ...blank, key: 'c', unitPrice: '800' }
    localStorage.setItem('changeOrderDraft:7', JSON.stringify({ title: '更換給水管', reason: '', drafts: [blank, pipe, nameless], photoIds: [], savedAt: '2026-12-09T08:00:00Z' }))
    renderNew()
    expect(document.querySelectorAll('.item-row__summary[aria-expanded="true"]')).toHaveLength(0)
    fireEvent.click(screen.getByRole('button', { name: /給水管/ }))
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    expect(await screen.findByText('第 2 項缺名稱')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /第 2 項（未命名）/ })).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByLabelText('項目名稱')).toHaveFocus()
    expect(bodies).toEqual([])

    fireEvent.change(screen.getByLabelText('項目名稱'), { target: { value: '止水閥' } })
    expect(screen.queryByText('請填項目名稱；不需要這一項，按「⋯」刪除')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    await screen.findByText('已儲存')
    expect(bodies[0].items).toEqual([expect.objectContaining({ name: '給水管' }), expect.objectContaining({ name: '止水閥' })])
  })

  it('fills a deduction item from the site measurements and keeps it a deduction', async () => {
    const bodies: unknown[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (init?.method === 'POST') {
          bodies.push(JSON.parse(String(init.body)))
          return respond(saved, 201)
        }
        if (url.endsWith('/measurements')) {
          return respond([{ name: '客廳', lengthCm: 520, widthCm: 410, heightCm: 0, note: '' }])
        }
        if (url.endsWith('/client-requests')) {
          return respond([])
        }
        return respond(url.includes('/change-orders/') ? saved : { id: 7, name: '王宅', clientName: '' })
      }),
    )
    const item = { key: 'x', trade: '木作', name: '取消客廳地板', unit: '坪', quantity: '1', unitPrice: '3000', brandModel: '', note: '', deduction: true }
    localStorage.setItem('changeOrderDraft:7', JSON.stringify({ title: '取消地板', reason: '', drafts: [item], photoIds: [], savedAt: '2026-12-09T08:00:00Z' }))
    renderNew()
    fireEvent.click(screen.getByRole('button', { name: /取消客廳地板/ }))
    fireEvent.click(await screen.findByRole('button', { name: '帶入丈量' }))
    const picker = within(screen.getByRole('group', { name: '帶入丈量' }))
    fireEvent.click(picker.getByRole('button', { name: '地坪 6.4 坪' }))
    expect(screen.getByLabelText('數量')).toHaveValue('6.4')
    expect(screen.getByRole('button', { name: '減項' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    await screen.findByText('已儲存')
    expect(bodies[0]).toMatchObject({ items: [expect.objectContaining({ unit: '坪', quantityMilli: -6400 })] })
  })

  it('shows the estimated margin of the restored items', () => {
    vi.stubGlobal('fetch', vi.fn(() => respond({ id: 7, name: '王宅', clientName: '' })))
    const item = { key: 'x', trade: '泥作', name: '壁磚', unit: '坪', quantity: '2', unitPrice: '4500', unitCost: '3800', brandModel: '', note: '', deduction: false }
    localStorage.setItem('changeOrderDraft:7', JSON.stringify({ title: '追加壁磚', reason: '', drafts: [item], photoIds: [], savedAt: '2026-12-09T08:00:00Z' }))
    renderNew()
    expect(screen.getByText('變更單毛利（15.6%）')).toBeInTheDocument()
    expect(printedText()).not.toMatch(/成本|毛利/)
    expect(screen.getByText('變更單毛利低於 20%，送出前再確認一次單價。')).toBeInTheDocument()
  })

  it('uses the target margin set in the studio profile', async () => {
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => respond(String(input).endsWith('/studio') ? { targetMarginPercent: 10 } : { id: 7, name: '王宅', clientName: '' })))
    const item = { key: 'x', trade: '泥作', name: '壁磚', unit: '坪', quantity: '2', unitPrice: '4500', unitCost: '3800', brandModel: '', note: '', deduction: false }
    localStorage.setItem('changeOrderDraft:7', JSON.stringify({ title: '追加壁磚', reason: '', drafts: [item], photoIds: [], savedAt: '2026-12-09T08:00:00Z' }))
    renderNew()
    await waitFor(() => expect(screen.queryByText(/變更單毛利低於/)).not.toBeInTheDocument())
    expect(screen.getByText('變更單毛利（15.6%）')).toBeInTheDocument()
  })

  it('starts over when the restored draft is discarded', () => {
    vi.stubGlobal('fetch', vi.fn(() => respond({ id: 7, name: '王宅', clientName: '' })))
    localStorage.setItem(
      'changeOrderDraft:7',
      JSON.stringify({ title: '舊標題', reason: '', drafts: [], photoIds: [], savedAt: '2026-12-09T08:00:00Z' }),
    )
    renderNew()
    fireEvent.click(screen.getByRole('button', { name: '清空重寫' }))
    fireEvent.click(screen.getByRole('button', { name: '確定清空重寫' }))
    expect(screen.queryByDisplayValue('舊標題')).toBeNull()
    expect(localStorage.getItem('changeOrderDraft:7')).toBeNull()
  })

  it('tells the client which of their requests the sent change order answers', async () => {
    const sent = { ...saved, status: 'sent', total: 3000, shareToken: 'co-token' }
    const request = {
      id: 3,
      caseId: 7,
      location: '主臥',
      description: '床頭加插座',
      requester: '王太太',
      status: 'converted',
      reply: '',
      changeOrderId: 9,
      createdAt: '2026-12-10T02:00:00Z',
      resolvedAt: null,
      photoIds: [],
    }
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input)
        if (url.endsWith('/client-requests')) {
          return respond([request])
        }
        if (url.endsWith('/link-states')) {
          return respond([])
        }
        return respond(url.includes('/change-orders/') ? sent : { id: 7, name: '王宅', clientName: '王太太' })
      }),
    )
    render(
      <MemoryRouter initialEntries={['/change-orders/9']}>
        <Routes>
          <Route path="/change-orders/:orderId" element={<ChangeOrderPage />} />
        </Routes>
      </MemoryRouter>,
    )
    const [line] = await screen.findAllByRole('link', { name: '傳到 LINE' })
    await waitFor(() => expect(decodeURIComponent(line.getAttribute('href') ?? '')).toContain('王太太您好，您提的「主臥」已整理成變更單 #1'))
  })

  it('offers a sent change order as an Excel download', async () => {
    const sent = { ...saved, status: 'sent', total: 3000, shareToken: 'co-token' }
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input)
        if (url.endsWith('/client-requests') || url.endsWith('/link-states')) {
          return respond([])
        }
        return respond(url.includes('/change-orders/') ? sent : { id: 7, name: '王宅', clientName: '王太太' })
      }),
    )
    render(
      <MemoryRouter initialEntries={['/change-orders/9']}>
        <Routes>
          <Route path="/change-orders/:orderId" element={<ChangeOrderPage />} />
        </Routes>
      </MemoryRouter>,
    )
    const link = await screen.findByRole('link', { name: '下載 Excel' })
    expect(link.getAttribute('href')).toBe('/api/change-orders/9/change-order.xlsx')
  })

  it('keeps the LINE share in the bottom bar and asks before withdrawing a sent change order', async () => {
    const sent = { ...saved, status: 'sent', total: 3000, shareToken: 'co-token', billing: { merged: false, periods: [{ number: 2, name: '木作進場' }] } }
    const posts: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (init?.method === 'POST') {
          posts.push(url)
          return respond({ ...sent, status: 'draft', shareToken: '' })
        }
        if (url.endsWith('/client-requests') || url.endsWith('/link-states')) {
          return respond([])
        }
        return respond(url.includes('/change-orders/') ? sent : { id: 7, name: '王宅', clientName: '王太太' })
      }),
    )
    render(
      <MemoryRouter initialEntries={['/change-orders/9']}>
        <Routes>
          <Route path="/change-orders/:orderId" element={<ChangeOrderPage />} />
        </Routes>
      </MemoryRouter>,
    )
    const card = await screen.findByRole('region', { name: '業主連結' })
    await waitFor(() => expect(card).toHaveTextContent('還沒傳給業主'))
    expect(screen.getByText('同意後這筆追加會併入工程款第 2 期（木作進場）請款')).toBeInTheDocument()
    const lineLinks = await screen.findAllByRole('link', { name: '傳到 LINE' })
    expect(lineLinks[lineLinks.length - 1].closest('.action-bar')).not.toBeNull()
    const withdraw = screen.getByRole('button', { name: '收回來改' })
    expect(withdraw.closest('.action-bar')).toBeNull()
    fireEvent.click(withdraw)
    expect(screen.getByRole('alertdialog')).toHaveTextContent('變更單的內容都還在，改好再按「送給業主簽認」')
    fireEvent.click(screen.getByRole('button', { name: '確定收回' }))
    await waitFor(() => expect(posts).toEqual(['/api/change-orders/9/withdraw']))
  })

  it('reminds the client on LINE once the reply-by date has passed and shows the reminder count', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-15T02:00:00Z'))
    const overdue = { ...saved, status: 'sent', total: -3000, shareToken: 'co-token', replyBy: '2026-12-12', extraDays: 2, lastRemindedAt: '2026-12-13T02:00:00Z', remindCount: 1 }
    const posts: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (init?.method === 'POST') {
          posts.push(url)
          return respond({ ...overdue, lastRemindedAt: '2026-12-15T02:00:00Z', remindCount: 2 })
        }
        if (url.endsWith('/client-requests') || url.endsWith('/link-states') || url.endsWith('/measurements')) {
          return respond([])
        }
        return respond(url.includes('/change-orders/') ? overdue : { id: 7, name: '信義區', clientName: '王太太' })
      }),
    )
    try {
      render(
        <MemoryRouter initialEntries={['/change-orders/9']}>
          <Routes>
            <Route path="/change-orders/:orderId" element={<ChangeOrderPage />} />
          </Routes>
        </MemoryRouter>,
      )
      const box = await screen.findByRole('region', { name: '變更單回覆提醒' })
      expect(within(box).getByText('上次提醒 12/13・共 1 次')).toBeTruthy()
      const remind = await within(box).findByRole('link', { name: 'LINE 提醒業主' })
      await waitFor(() => expect(decodeURIComponent(remind.getAttribute('href') ?? '')).toContain('王太太您好'))
      const text = decodeURIComponent(remind.getAttribute('href') ?? '')
      expect(text).toContain('變更單「#1 更換給水管」，不知道您看過了嗎？')
      expect(text).toContain('減少 NT$ 3,000，完工日會延後 2 天')
      expect(text).toContain('/s/co-token')
      fireEvent.click(remind)
      expect(await within(box).findByText('上次提醒 12/15・共 2 次')).toBeTruthy()
      expect(posts).toEqual(['/api/change-orders/9/reminded'])
    } finally {
      vi.useRealTimers()
    }
  })

  it('offers no reminder before the reply-by date', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-15T02:00:00Z'))
    const waiting = { ...saved, status: 'sent', total: 3000, shareToken: 'co-token', replyBy: '2026-12-15' }
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input)
        if (url.endsWith('/client-requests') || url.endsWith('/link-states') || url.endsWith('/measurements')) {
          return respond([])
        }
        return respond(url.includes('/change-orders/') ? waiting : { id: 7, name: '王宅', clientName: '' })
      }),
    )
    try {
      render(
        <MemoryRouter initialEntries={['/change-orders/9']}>
          <Routes>
            <Route path="/change-orders/:orderId" element={<ChangeOrderPage />} />
          </Routes>
        </MemoryRouter>,
      )
      expect(await screen.findByText('請業主於 12/15（二）前回覆')).toBeTruthy()
      expect(screen.queryByRole('link', { name: 'LINE 提醒業主' })).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it('keeps the share link after sending a new change order even when the reload of the created draft answers late', async () => {
    const sent = { ...saved, status: 'sent', total: 12000, shareToken: 'co-token' }
    let answerReload: (() => void) | null = null
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (init?.method === 'POST') {
          return url.endsWith('/send') ? respond(sent) : respond(saved, 201)
        }
        if (url.endsWith('/change-orders/9')) {
          return new Promise<Response>((resolve) => {
            answerReload = () => resolve(new Response(JSON.stringify(saved), { status: 200, headers: { 'Content-Type': 'application/json' } }))
          })
        }
        if (url.endsWith('/studio')) {
          return respond(completeStudio)
        }
        return respond(url.endsWith('/client-requests') || url.endsWith('/link-states') || url.endsWith('/measurements') ? [] : { id: 7, name: '王宅', clientName: '王太太' })
      }),
    )
    const item = { key: 'x', trade: '水電', name: '給水管', unit: '式', quantity: '1', unitPrice: '12000', brandModel: '', note: '', deduction: false }
    localStorage.setItem('changeOrderDraft:7', JSON.stringify({ title: '更換給水管', reason: '', drafts: [item], photoIds: [], savedAt: '2026-12-09T08:00:00Z' }))
    renderNew()
    fireEvent.click(screen.getByRole('button', { name: '送給業主簽認' }))
    expect(await screen.findByRole('region', { name: '業主連結' })).toBeInTheDocument()

    await act(async () => answerReload?.())
    expect(screen.getByRole('region', { name: '業主連結' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '送給業主簽認' })).not.toBeInTheDocument()
  })
  it('keeps an existing change order out of reach until it has loaded so typing is not overwritten and saving cannot replace its items', async () => {
    const existing = { ...saved, total: 12000, items: [{ trade: '水電', name: '給水管', unit: '式', quantity: 1, unitPrice: 12000, amount: 12000, brandModel: '', note: '', deduction: false }] }
    let answerOrder: (() => void) | undefined
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input)
        if (url.endsWith('/change-orders/9')) {
          return new Promise<Response>((resolve) => {
            answerOrder = () => resolve(new Response(JSON.stringify(existing), { status: 200, headers: { 'Content-Type': 'application/json' } }))
          })
        }
        return respond(url.endsWith('/client-requests') || url.endsWith('/link-states') || url.endsWith('/measurements') ? [] : { id: 7, name: '王宅', clientName: '王太太' })
      }),
    )
    render(
      <MemoryRouter initialEntries={['/change-orders/9']}>
        <Routes>
          <Route path="/change-orders/:orderId" element={<ChangeOrderPage />} />
        </Routes>
      </MemoryRouter>,
    )

    expect(screen.getByText('載入中…')).toBeInTheDocument()
    expect(screen.queryByLabelText(/^為什麼要改/)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '儲存' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '送給業主簽認' })).not.toBeInTheDocument()

    await act(async () => answerOrder?.())
    expect(await screen.findByLabelText(/^為什麼要改/)).toHaveValue('更換給水管')
    expect(screen.queryByText('載入中…')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: '儲存' })).toBeInTheDocument()
  })
})

describe('ChangeOrderPage default unit reminder', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
    forgetTargetMargin()
  })

  const libraryItem = { id: 1, trade: '水電', name: '插座新增', unit: '處', unitPrice: 1500, brandModel: '', unitCost: 0, useCount: 3 }

  function stubServer() {
    const calls: { method: string; url: string; body?: unknown }[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        const method = init?.method ?? 'GET'
        const body = init?.body ? JSON.parse(String(init.body)) : undefined
        calls.push({ method, url, body })
        if (method === 'POST') {
          return url.endsWith('/send') ? respond({ ...saved, status: 'sent', shareToken: 'co-token' }) : respond({ ...saved, items: body.items }, 201)
        }
        if (url.startsWith('/api/catalog')) {
          return respond([libraryItem])
        }
        if (url.endsWith('/change-orders/9')) {
          return respond(saved)
        }
        if (url.endsWith('/studio')) {
          return respond(completeStudio)
        }
        return respond(url.endsWith('/client-requests') || url.endsWith('/link-states') || url.endsWith('/measurements') ? [] : { id: 7, name: '王宅', clientName: '王太太' })
      }),
    )
    return calls
  }

  function seedDraft() {
    const item = { key: 'x', trade: '水電', name: '插座新增', unit: '式', quantity: '4', unitPrice: '12000', brandModel: '', note: '', deduction: false }
    localStorage.setItem('changeOrderDraft:7', JSON.stringify({ title: '增加插座', reason: '', drafts: [item], photoIds: [], savedAt: '2026-12-09T08:00:00Z' }))
  }

  it('reminds before sending and applies the library unit on request', async () => {
    const calls = stubServer()
    seedDraft()
    renderNew()
    fireEvent.click(screen.getByRole('button', { name: '送給業主簽認' }))
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('1 項還是預設單位「式」')
    expect([...document.querySelectorAll('.button--primary')].map(({ textContent }) => textContent)).toEqual(['送給業主簽認'])
    expect(calls.some((call) => call.method === 'POST')).toBe(false)

    fireEvent.click(within(alert).getByRole('button', { name: '插座新增 套用項目庫' }))
    fireEvent.click(screen.getByRole('button', { name: '送出' }))
    expect(await screen.findByRole('region', { name: '業主連結' })).toBeInTheDocument()
    const created = calls.find((call) => call.method === 'POST' && call.url.endsWith('/change-orders'))
    expect((created?.body as { items: unknown[] } | undefined)?.items[0]).toEqual(expect.objectContaining({ unit: '處', unitPrice: 1500 }))
  })

  it('sends as is on request', async () => {
    const calls = stubServer()
    seedDraft()
    renderNew()
    fireEvent.click(screen.getByRole('button', { name: '送給業主簽認' }))
    fireEvent.click(await screen.findByRole('button', { name: '照樣送出' }))
    expect(await screen.findByRole('region', { name: '業主連結' })).toBeInTheDocument()
    const created = calls.find((call) => call.method === 'POST' && call.url.endsWith('/change-orders'))
    expect((created?.body as { items: unknown[] } | undefined)?.items[0]).toEqual(expect.objectContaining({ unit: '式', unitPrice: 12000 }))
  })
})

describe('ChangeOrderPage items without a trade', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
    forgetTargetMargin()
  })

  function start(schedule: unknown[] = [{ trade: '水電工程', doneAt: null }, { trade: '拆除', doneAt: null }]) {
    const created: { items: { name: string; trade: string }[] }[] = []
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (init?.method === 'POST') {
        if (url.endsWith('/change-orders')) {
          created.push(JSON.parse(String(init.body)))
        }
        return respond({ ...saved, status: url.endsWith('/send') ? 'sent' : 'draft', shareToken: url.endsWith('/send') ? 'tok' : '' }, 201)
      }
      if (url.endsWith('/studio')) {
        return respond(completeStudio)
      }
      return respond(url.endsWith('/schedule') ? schedule : url.endsWith('/cases/7') ? { id: 7, name: '王宅', clientName: '王太太' } : [])
    }))
    const item = { key: 'x', trade: '', name: '更換給水管', unit: '組', quantity: '1', unitPrice: '9000', brandModel: '', note: '', deduction: false }
    localStorage.setItem('changeOrderDraft:7', JSON.stringify({ title: '管線太舊', reason: '', drafts: [item, { ...item, key: 'y', name: '清運' }, { ...item, key: 'z', name: '補漆', trade: '油漆' }], photoIds: [], savedAt: '2026-12-09T08:00:00Z' }))
    renderNew()
    fireEvent.click(screen.getByRole('button', { name: '送給業主簽認' }))
    return created
  }

  it('names them before sending and sets each trade in one tap', async () => {
    const created = start()
    const notice = await screen.findByRole('alert')
    expect(notice).toHaveTextContent('2 項還沒選工種，師傅的「施工項目」看不到')
    const pipes = await within(notice).findByRole('group', { name: '更換給水管的工種' })
    expect(within(pipes).getAllByRole('button').map(({ textContent }) => textContent)).toEqual(['水電工程', '別的工種'])
    fireEvent.click(within(pipes).getByRole('button', { name: '水電工程' }))
    fireEvent.click(within(within(notice).getByRole('group', { name: '清運的工種' })).getByRole('button', { name: '拆除' }))
    expect(created).toEqual([])
    expect(notice).toHaveTextContent('工種都選好了')
    expect([...document.querySelectorAll('.button--primary')].map(({ textContent }) => textContent)).toEqual(['送給業主簽認'])
    fireEvent.click(within(notice).getByRole('button', { name: '送出' }))
    expect(await screen.findByRole('region', { name: '業主連結' })).toBeInTheDocument()
    expect(created[0].items.map(({ name, trade }) => [name, trade])).toEqual([['更換給水管', '水電工程'], ['清運', '拆除'], ['補漆', '油漆']])
  })

  it('offers every trade when the suggestion is wrong, and sends as is only when told to', async () => {
    const created = start()
    const pipes = await screen.findByRole('group', { name: '更換給水管的工種' })
    fireEvent.click(within(pipes).getByRole('button', { name: '別的工種' }))
    expect(within(pipes).getByRole('button', { name: '拆除' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '照樣送出' }))
    expect(await screen.findByRole('region', { name: '業主連結' })).toBeInTheDocument()
    expect(created[0].items.map(({ trade }) => trade)).toEqual(['', '', '油漆'])
  })
})

describe('ChangeOrderPage follow-ups', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
    forgetTargetMargin()
  })

  const issue = {
    id: 4, caseId: 7, crewAssignmentId: 5, trade: '水電', crewName: '阿明', reporter: '阿明', description: '牆內漏水', waiting: true, status: 'handled', reply: '', todoId: null, todoDone: false,
    changeOrderId: 9, changeOrderNumber: 1, changeOrderStatus: 'approved', resultUntold: true, createdAt: '2026-12-10T02:00:00Z', handledAt: null, lineSentAt: null, photoIds: [],
  }

  function openOrder(order: object, summary: object, crewIssue: object = issue) {
    const posts: string[] = []
    let settled = false
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (init?.method === 'PUT') {
          posts.push(`${url} ${String(init.body)}`)
          return respond({ id: 5 })
        }
        if (init?.method === 'POST') {
          posts.push(url)
          settled = settled || !url.endsWith('/link')
          return respond(url.endsWith('/link') ? { token: 'crewtoken' } : url.endsWith('/park') ? { ...saved, ...order, parked: true } : { ...issue, resultUntold: false })
        }
        if (url.endsWith('/change-orders/9')) {
          return respond({ ...saved, ...order })
        }
        if (url.endsWith('/crew-issues')) {
          return respond([crewIssue])
        }
        return respond(/client-requests|measurements|link-states|selections/.test(url) ? [] : { id: 7, name: '王宅', clientName: '', summary: settled ? {} : summary })
      }),
    )
    render(
      <MemoryRouter initialEntries={['/change-orders/9']}>
        <Routes>
          <Route path="/change-orders/:orderId" element={<ChangeOrderPage />} />
        </Routes>
      </MemoryRouter>,
    )
    return posts
  }

  it('asks to tell the crew after the client decides and goes away once sent', async () => {
    const posts = openOrder({ status: 'approved', decidedBy: '王先生', decidedAt: '2026-12-11T02:00:00Z' }, { crewResultsToTell: [9] })
    const notice = await screen.findByRole('region', { name: '告訴師傅業主的決定' })
    expect(notice).toHaveTextContent('業主決定好了，還沒告訴阿明')
    fireEvent.click(within(notice).getByRole('button', { name: 'LINE 告訴師傅' }))
    const line = await within(notice).findByRole('link', { name: '傳到 LINE' })
    expect(decodeURIComponent(line.getAttribute('href') ?? '')).toContain('業主同意變更了')
    fireEvent.click(line)
    await waitFor(() => expect(screen.queryByRole('region', { name: '告訴師傅業主的決定' })).toBeNull())
    expect(posts.filter((path) => !path.startsWith('/api/share-links/'))).toEqual(['/api/schedule/5/link', '/api/crew-issues/4/line-sent'])
  })

  const approved = { status: 'approved', decidedBy: '王先生', decidedAt: '2026-12-11T02:00:00Z' }
  const offer = { ...issue, payOffer: { agreedPay: 88000, added: 3000 } }

  it('keeps the signature small beside the status until it is tapped', async () => {
    openOrder({ ...approved, signed: true }, {})
    fireEvent.click(await screen.findByRole('button', { name: '看大圖：王先生 的簽名' }))
    expect(within(screen.getByRole('dialog', { name: '王先生 的簽名' })).getByRole('img')).toBeInTheDocument()
  })

  it('offers the new agreed pay and sends it with the decision', async () => {
    const posts = openOrder(approved, { crewResultsToTell: [9] }, offer)
    const notice = await screen.findByRole('region', { name: '告訴師傅業主的決定' })
    expect(notice).toHaveTextContent('原本 NT$ 88,000，照變更單的成本加 NT$ 3,000')
    expect(posts).toEqual([])
    fireEvent.click(within(notice).getByRole('button', { name: '改工錢並告訴師傅' }))
    const line = await within(notice).findByRole('link', { name: '傳到 LINE' })
    expect(posts).toEqual(['/api/schedule/5/agreed-pay {"agreedPay":91000,"extras":[{"issueId":4,"included":true}]}', '/api/schedule/5/link'])
    expect(decodeURIComponent(line.getAttribute('href') ?? '')).toContain('工錢加 NT$ 3,000，議定工錢改為 NT$ 91,000，請在連結裡確認。')
  })

  it('tells only the decision when the pay stays as it is', async () => {
    const posts = openOrder(approved, { crewResultsToTell: [9] }, offer)
    fireEvent.click(await screen.findByRole('button', { name: '先不改工錢' }))
    const line = await screen.findByRole('link', { name: '傳到 LINE' })
    expect(posts).toEqual(['/api/schedule/5/link'])
    expect(decodeURIComponent(line.getAttribute('href') ?? '')).not.toContain('工錢')
  })

  it('goes away when the designer says the crew needs no message', async () => {
    const posts = openOrder({ status: 'rejected' }, { crewResultsToTell: [9] })
    fireEvent.click(await screen.findByRole('button', { name: '不用通知' }))
    await waitFor(() => expect(screen.queryByRole('region', { name: '告訴師傅業主的決定' })).toBeNull())
    expect(posts).toEqual(['/api/crew-issues/4/dismiss-result'])
  })

  it('offers to shift the later crews once the client agreed to more days, and drops it when told no', async () => {
    const posts = openOrder({ ...approved, extraDays: 3, shift: { visitId: 5, caseName: '王宅', startsOn: '2026-12-14', endsOn: '2026-12-19', orderIds: [9], extraDays: 3 } } as never, { changeOrdersToShift: [9] })
    const offered = await screen.findByRole('region', { name: '順延排程' })
    expect(offered).toHaveTextContent('業主同意加 3 天，後面的師傅還是原本的日期')
    expect(within(offered).getByRole('button', { name: '看順延後的日期' })).toHaveClass('button--primary')
    expect(posts).toEqual([])
    fireEvent.click(within(offered).getByRole('button', { name: '不用順延' }))
    await waitFor(() => expect(screen.queryByRole('region', { name: '順延排程' })).toBeNull())
    expect(posts).toEqual(['/api/change-orders/9/shift-settled'])
  })

  it('asks once about two change orders that both add days', async () => {
    const posts = openOrder({ ...approved, extraDays: 3, shift: { visitId: 5, caseName: '王宅', startsOn: '2026-12-14', endsOn: '2026-12-21', orderIds: [8, 9], extraDays: 5 } } as never, { changeOrdersToShift: [8, 9] })
    const offered = await screen.findByRole('region', { name: '順延排程' })
    expect(offered).toHaveTextContent('業主同意 2 張變更單共加 5 天，後面的師傅還是原本的日期')
    fireEvent.click(within(offered).getByRole('button', { name: '不用順延' }))
    await waitFor(() => expect(screen.queryByRole('region', { name: '順延排程' })).toBeNull())
    expect(posts).toEqual(['/api/change-orders/8/shift-settled', '/api/change-orders/9/shift-settled'])
  })

  it('says a crew is standing still behind the draft and lets the designer drop it', async () => {
    const posts = openOrder({}, { crewChangeDrafts: [9] })
    expect(await screen.findByText('師傅停工等這張變更單，還沒傳給業主。')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '這張先不傳了' }))
    await waitFor(() => expect(screen.queryByText('師傅停工等這張變更單，還沒傳給業主。')).toBeNull())
    expect(posts).toEqual(['/api/change-orders/9/park'])
  })

  it('cannot send a draft without lines, says why, and offers to delete it at the top', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input)
        if (url.endsWith('/change-orders/9')) {
          return respond({ ...saved, total: 0, items: [] })
        }
        return respond(/client-requests|measurements|link-states|catalog|selection/.test(url) ? [] : { id: 7, name: '王宅', clientName: '' })
      }),
    )
    render(
      <MemoryRouter initialEntries={['/change-orders/9']}>
        <Routes>
          <Route path="/change-orders/:orderId" element={<ChangeOrderPage />} />
        </Routes>
      </MemoryRouter>,
    )
    expect(await screen.findByRole('button', { name: '刪除這張空草稿' })).toBeInTheDocument()
    const send = screen.getByRole('button', { name: '送給業主簽認' })
    expect(send).toBeDisabled()
    expect(send).toHaveAccessibleDescription('還沒有項目，加了才能送給業主')
    expect(screen.getByRole('button', { name: '儲存' })).toBeEnabled()
    fireEvent.click(screen.getByRole('button', { name: '＋ 加項目' }))
    fireEvent.click(screen.getByRole('button', { name: '空白項目' }))
    fireEvent.change(screen.getByLabelText('項目名稱'), { target: { value: '搬運' } })
    expect(send).toBeEnabled()
    expect(screen.queryByText('還沒有項目，加了才能送給業主')).toBeNull()
    expect(screen.getByRole('button', { name: '刪除這張草稿' })).toBeInTheDocument()
  })
})
