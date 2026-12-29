import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ShareView } from '../../api/types.ts'
import ShareInvoiceInfo from './ShareInvoiceInfo.tsx'

function respond(value: unknown) {
  return Promise.resolve(new Response(JSON.stringify(value), { status: 200, headers: { 'Content-Type': 'application/json' } }))
}

describe('ShareInvoiceInfo', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('stays folded until opened, checks the business id and sends it as the client', async () => {
    const view = { kind: 'payment', case: { name: '陳宅', address: '', clientName: '陳先生' } } as ShareView
    const fetchMock = vi.fn((_input: RequestInfo | URL, _init?: RequestInit) => respond(view))
    vi.stubGlobal('fetch', fetchMock)
    const onUpdated = vi.fn()
    render(<ShareInvoiceInfo token="pay-1" info={null} clientName="陳先生" onUpdated={onUpdated} />)

    const form = screen.getByRole('form', { hidden: true, name: '發票資訊' })
    expect(form.closest('details')).not.toHaveAttribute('open')
    fireEvent.click(screen.getByRole('heading', { name: '發票資訊' }))
    expect(form.closest('details')).toHaveAttribute('open')
    expect(screen.getByText('還沒填，要開發票請填')).toBeInTheDocument()
    expect(within(form).getByText('填一次，之後每期都用這份。')).toBeVisible()
    expect(within(form).queryByRole('button', { name: '不填' })).not.toBeInTheDocument()
    fireEvent.click(within(form).getByRole('button', { name: '公司' }))
    fireEvent.change(within(form).getByLabelText('發票抬頭'), { target: { value: '陳氏股份有限公司' } })
    fireEvent.change(within(form).getByLabelText('統一編號'), { target: { value: '22099132' } })
    fireEvent.click(within(form).getByRole('button', { name: '送出發票資訊' }))
    expect(await within(form).findByText('統一編號不正確，請確認 8 位數字')).toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalled()

    fireEvent.change(within(form).getByLabelText('統一編號'), { target: { value: '22099131' } })
    fireEvent.click(within(form).getByRole('button', { name: '送出發票資訊' }))
    await waitFor(() => expect(onUpdated).toHaveBeenCalledWith(view))
    const [url, init] = fetchMock.mock.calls[0]
    expect(String(url)).toBe('/api/share/pay-1/invoice-info')
    expect(init?.method).toBe('PUT')
    expect(JSON.parse(String(init?.body))).toEqual({ buyerType: 'company', buyerName: '陳氏股份有限公司', taxId: '22099131', carrier: '' })
    expect(await screen.findByText('已收到發票資訊，謝謝您。')).toBeInTheDocument()
  })

  it('stays folded with a summary once filled', () => {
    render(<ShareInvoiceInfo token="pay-1" info={{ buyerType: 'personal', buyerName: '', taxId: '', carrier: '/ABC1234' }} clientName="陳先生" onUpdated={vi.fn()} />)
    expect(screen.getByText('個人・陳先生・載具 /ABC1234')).toBeInTheDocument()
    expect(screen.getByRole('group', { hidden: true, name: '發票開給' }).closest('details')).not.toHaveAttribute('open')
    expect(screen.getByRole('button', { hidden: true, name: '更新發票資訊' })).toBeInTheDocument()
  })
})
