import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { heldServer } from '../test/heldServer.ts'
import { settleEffects } from '../test/settle.ts'
import ChangeOrderPage from './ChangeOrderPage.tsx'

const line = (name: string, selectionId?: number) => ({ trade: '泥作', name, unit: '式', quantityMilli: 1000, unitPrice: 5000, brandModel: '', note: '', amount: 5000, selectionId })
const order = {
  id: 5, caseId: 7, number: 2, title: '換磁磚', reason: '', status: 'draft', items: [line('地磚價差', 9), line('補貼工')], total: 10000, tax: 0, taxRate: 0, photoIds: [], extraDays: 0, replyDays: 0,
  shareToken: '', decidedBy: '', decidedAt: null, rejectReason: '', signed: false, createdAt: '', sentAt: null, replyBy: '', parked: false,
}
const studio = { name: '木光', phone: '0912', lineId: 'wood', taxId: '', address: '', bankName: '', bankAccount: '', accountName: '', targetMarginPercent: 20, issuesInvoices: false }
const selection = { id: 9, caseId: 7, location: '客浴', item: '地磚', spec: '', note: '', trade: '泥作', status: 'confirmed', changeOrderId: 5, photoIds: [], priceDelta: 5000 }
const request = { id: 3, caseId: 7, location: '客浴', description: '想換磁磚', status: 'converted', changeOrderId: 5, createdAt: '2026-12-01T00:00:00Z', photoIds: [] }
const selectionsKey = 'GET /cases/7/selections'

function serve(over: object = {}, studioOver: object = {}) {
  const current = { ...order, ...over }
  return heldServer({
    'PUT /change-orders/5': { body: { ...current, items: [line('補貼工')], total: 5000 } },
    'POST /change-orders/5/send': { body: { ...current, status: 'sent', shareToken: 'tok' } },
    'POST /cases/7/change-orders': { body: current },
    'GET /change-orders/5': { body: current },
    'GET /cases/7/selection-take-backs': { body: [] },
    [selectionsKey]: { body: [selection] },
    'GET /cases/7/client-requests': { body: [request] },
    'GET /cases/7/needs': { body: { needs: [] } },
    'GET /cases/7/': { body: [] },
    'GET /cases/7': { body: { id: 7, name: '王宅', clientName: '王先生', budget: 0, summary: {} } },
    'GET /change-orders/billing-preview': { body: {} },
    'GET /studio': { body: { ...studio, ...studioOver } },
    'GET /catalog': { body: [] },
  })
}

function show(path = '/change-orders/5') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/change-orders/:orderId" element={<ChangeOrderPage />} />
        <Route path="/cases/:caseId/change-orders/new" element={<ChangeOrderPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
})

async function removeFirstLine() {
  fireEvent.click(await screen.findByRole('button', { name: /地磚價差/ }))
  fireEvent.click(await screen.findByRole('button', { name: '第 1 項其他動作' }))
  fireEvent.click(await screen.findByRole('menuitem', { name: '刪除' }))
}

describe('a change order on a slow network', () => {
  it('says the price difference went back to selections even before the selections loaded', async () => {
    const server = serve()
    server.hold(selectionsKey)
    show()
    await screen.findByDisplayValue('換磁磚')
    await removeFirstLine()
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    expect(await screen.findByText('已儲存，拿掉的價差已放回選材頁')).toBeVisible()
  })

  it('waits for what deleting undoes before asking', async () => {
    const server = serve()
    const release = server.hold(selectionsKey)
    show()
    fireEvent.click(await screen.findByRole('button', { name: '刪除這張草稿' }))
    expect(await screen.findByRole('button', { name: '處理中…' })).toBeDisabled()
    release()
    expect(await screen.findByText(/的價差會放回選材頁，業主提的需求會變回還沒處理/)).toBeVisible()
  })

  it('checks the studio profile that is still loading before sending', async () => {
    const server = serve({}, { phone: '', lineId: '' })
    const release = server.hold('GET /studio')
    show()
    fireEvent.click(await screen.findByRole('button', { name: '送給業主簽認' }))
    expect(await screen.findByRole('button', { name: '處理中…' })).toBeDisabled()
    release()
    fireEvent.change(await screen.findByLabelText(/^為什麼要改/), { target: { value: '換磁磚和門檻' } })
    fireEvent.click(await screen.findByRole('button', { name: '先不填，照樣傳' }))
    await waitFor(() => expect(server.sent('POST', '/change-orders/5/send')).toHaveLength(1))
    expect(server.sent('PUT', '/change-orders/5').map(({ body }) => (body as { title: string }).title)).toEqual(['換磁磚和門檻'])
  })

  it('creates one change order when save is tapped twice', async () => {
    const server = serve()
    show('/cases/7/change-orders/new')
    fireEvent.change(await screen.findByLabelText(/^為什麼要改/), { target: { value: '換磁磚' } })
    fireEvent.change(screen.getByLabelText('項目名稱'), { target: { value: '補貼工' } })
    fireEvent.change(screen.getByLabelText('單價（元）'), { target: { value: '5000' } })
    const release = server.hold('POST /cases/7/change-orders')
    const save = screen.getByRole('button', { name: '儲存' })
    fireEvent.click(save)
    fireEvent.click(save)
    await settleEffects()
    release()
    await screen.findByText('已儲存')
    expect(server.sent('POST', '/cases/7/change-orders')).toHaveLength(1)
  })

  it('holds the LINE message until it knows the client asked for this change', async () => {
    const server = serve({ status: 'sent', shareToken: 'tok' })
    const release = server.hold('GET /cases/7/client-requests')
    show()
    await screen.findByRole('region', { name: '業主連結' })
    await settleEffects()
    expect(screen.queryByRole('link', { name: '傳到 LINE' })).toBeNull()
    release()
    const [link] = await screen.findAllByRole('link', { name: '傳到 LINE' })
    expect(decodeURIComponent(link.getAttribute('href') ?? '')).toContain('王先生')
  })
})
