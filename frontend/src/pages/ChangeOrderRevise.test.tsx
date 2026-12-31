import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { heldServer } from '../test/heldServer.ts'
import ChangeOrderPage from './ChangeOrderPage.tsx'

const line = (name: string, selectionId?: number) => ({ trade: '木作', name, unit: '式', quantityMilli: 1000, unitPrice: 9000, brandModel: '', note: '', amount: 9000, selectionId })
const base = { caseId: 7, title: '加做書櫃', reason: '客廳收納不夠', photoIds: [3], total: 18000, shareToken: '', decidedBy: '', decidedAt: null, sentAt: null, rejectReason: '', createdAt: '2026-12-10T02:00:00Z', signed: false, extraDays: 3, replyDays: 7, replyBy: '' }
const declined = { ...base, id: 9, number: 1, status: 'rejected', items: [line('書櫃'), line('檯面價差', 5)], decidedBy: '林小姐', decidedAt: '2026-12-11T02:00:00Z', rejectReason: '太貴了' }
const revision = { ...base, id: 12, number: 2, status: 'draft', items: [line('書櫃')], total: 9000, revises: { id: 9, number: 1, status: 'rejected', rejectReason: '太貴了' } }

function open(path: string, orders: object[] = [declined, revision]) {
  const server = heldServer({
    ...Object.fromEntries(orders.map((order) => [`GET /change-orders/${(order as { id: number }).id}`, { body: order }])),
    'POST /change-orders/9/revise': { body: revision },
    'DELETE /change-orders/12': { body: null },
    'GET /cases/7/client-requests': { body: [] },
    'GET /cases/7/selections': { body: [] },
    'GET /cases/7': { body: { id: 7, name: '林宅', clientName: '林小姐' } },
    'GET /': { body: [] },
  })
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/change-orders/:orderId" element={<ChangeOrderPage />} />
      </Routes>
    </MemoryRouter>,
  )
  return server
}

describe('a change order the client declined', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  it('opens a filled-in draft with one tap, keeps the reason in view and says what was left out', async () => {
    const server = open('/change-orders/9')
    const revise = await screen.findByRole('button', { name: '修改再傳' })
    expect(revise).toHaveClass('button--primary')
    fireEvent.click(revise)
    fireEvent.click(revise)
    expect(await screen.findByRole('heading', { name: '變更單 #2' })).toBeInTheDocument()
    expect(server.sent('POST', '/change-orders/9/revise')).toHaveLength(1)
    expect(await screen.findByLabelText(/^為什麼要改/)).toHaveValue('加做書櫃')
    expect(screen.getByDisplayValue('3')).toHaveAccessibleName('工期增加（天）')
    const reason = screen.getByRole('region', { name: '業主為什麼退回' })
    expect(reason).toHaveTextContent('改自業主退回的 #1：太貴了')
    expect(screen.getByRole('link', { name: '看 #1' })).toHaveAttribute('href', '/change-orders/9')
    expect(screen.getByText('「檯面價差」業主正在重選或已開在別張，沒有放進這張。')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '刪除這張草稿' }))
    expect(await screen.findByText(/業主退回的 #1 會留著/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('link', { name: '看 #1' }))
    expect(await screen.findByRole('heading', { name: '變更單 #1' })).toBeInTheDocument()
    expect(await screen.findByText('退回原因：太貴了')).toBeInTheDocument()
    expect(screen.getByText(/ 於 .*\d 退回$/)).toBeInTheDocument()
  })

  it('leads to the replacement instead of asking again once there is one', async () => {
    open('/change-orders/9', [{ ...declined, revisedBy: { id: 12, number: 2, status: 'sent' } }])
    expect(await screen.findByText('已改成 #2（等業主簽）')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '看 #2' })).toHaveAttribute('href', '/change-orders/12')
    expect(screen.queryByRole('button', { name: '修改再傳' })).toBeNull()
  })

  it('says why it could not open a new one', async () => {
    const server = open('/change-orders/9')
    const revise = await screen.findByRole('button', { name: '修改再傳' })
    server.fail('POST /change-orders/9/revise')
    fireEvent.click(revise)
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    await waitFor(() => expect(revise).toBeEnabled())
  })
})
