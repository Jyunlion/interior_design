import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useState, type ReactNode } from 'react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ClientRefund, Settlement, SettlementOverview } from '../api/types.ts'
import ClientRefunds from './ClientRefunds.tsx'

const current = { balance: -10000, dueNow: -10000 } as Settlement
const caseData = { id: 3, name: '信義區住宅', clientName: '王先生' }
const recorded: ClientRefund = { id: 9, caseId: 3, refundedOn: '2026-12-19', amount: 4000, method: 'cash', note: '現金交給業主', createdAt: '2026-12-19T02:00:00Z' }

function overview(patch: Partial<SettlementOverview>): SettlementOverview {
  return { ready: true, current, latest: null, refunds: [], deletedRefunds: [], refundedTotal: 0, refundable: 10000, ...patch }
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(status === 204 ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function Harness({ initial, next }: { initial: SettlementOverview; next: SettlementOverview }) {
  const [shown, setShown] = useState(initial)
  return <ClientRefunds caseData={caseData} overview={shown} shareToken="tok" onChanged={() => setShown(next)} />
}

function wrapper({ children }: { children: ReactNode }) {
  return <MemoryRouter>{children}</MemoryRouter>
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('ClientRefunds', () => {
  it('scrolls into view when opened from an overpayment reminder', () => {
    const scroll = vi.fn()
    Element.prototype.scrollIntoView = scroll
    render(
      <MemoryRouter initialEntries={['/cases/3/settlement#client-refunds']}>
        <ClientRefunds caseData={caseData} overview={overview({})} shareToken="" onChanged={() => {}} />
      </MemoryRouter>,
    )
    expect(screen.getByRole('region', { name: '退款給業主' })).toHaveAttribute('id', 'client-refunds')
    expect(scroll).toHaveBeenCalledTimes(1)
  })

  it('stays hidden without overpayment or refunds', () => {
    const { container } = render(<ClientRefunds caseData={caseData} overview={overview({ refundable: 0 })} shareToken="" onChanged={() => {}} />, { wrapper })
    expect(container).toBeEmptyDOMElement()
  })

  it('records a refund and offers the LINE message', async () => {
    const fetchMock = vi.fn(() => Promise.resolve(jsonResponse(recorded, 201)))
    vi.stubGlobal('fetch', fetchMock)
    render(<Harness initial={overview({})} next={overview({ refunds: [recorded], refundedTotal: 4000, refundable: 6000 })} />, { wrapper })
    expect(screen.getByText('NT$ 10,000')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '＋ 記錄退款' }))
    expect(screen.getByLabelText(/^退款金額/)).toHaveValue('10000')
    fireEvent.change(screen.getByLabelText(/^退款金額/), { target: { value: '10001' } })
    expect(screen.getByRole('button', { name: '記錄退款' })).toBeDisabled()
    expect(screen.getByText('不能超過 NT$ 10,000')).toBeInTheDocument()
    expect(screen.getByLabelText(/^退款金額/)).toHaveAttribute('aria-invalid', 'true')
    fireEvent.change(screen.getByLabelText(/^退款金額/), { target: { value: '4k' } })
    expect(screen.getByRole('button', { name: '記錄退款' })).toBeDisabled()
    expect(screen.getByText('請填整數金額，例如 300,000 或 30 萬')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText(/^退款金額/), { target: { value: '0.4萬' } })
    expect(screen.getByText(/＝ NT\$\s4,000/)).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('退款日期'), { target: { value: '2026-12-19' } })
    fireEvent.change(screen.getByLabelText('退款方式'), { target: { value: 'cash' } })
    fireEvent.change(screen.getByLabelText('備註（業主看不到）'), { target: { value: ' 現金交給業主 ' } })
    fireEvent.click(screen.getByRole('button', { name: '記錄退款' }))

    expect(await screen.findByText('傳 LINE 告訴業主已退款')).toBeInTheDocument()
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('/api/cases/3/refunds')
    expect(JSON.parse(String(init.body))).toEqual({ refundedOn: '2026-12-19', amount: 4000, method: 'cash', note: '現金交給業主', accountLast5: '' })
    expect(screen.getByRole('link', { name: '傳到 LINE' }).getAttribute('href')).toContain(encodeURIComponent('以現金退還給您'))
    expect(screen.getByText('現金交給業主')).toBeInTheDocument()
    expect(screen.getByText('NT$ 6,000')).toBeInTheDocument()
  })

  it('records the account last five digits for a transfer', async () => {
    const transfer = { ...recorded, method: 'transfer' as const, note: '', accountLast5: '12345' }
    const fetchMock = vi.fn(() => Promise.resolve(jsonResponse(transfer, 201)))
    vi.stubGlobal('fetch', fetchMock)
    render(<Harness initial={overview({})} next={overview({ refunds: [transfer], refundedTotal: 4000, refundable: 6000 })} />, { wrapper })
    fireEvent.click(screen.getByRole('button', { name: '＋ 記錄退款' }))
    fireEvent.change(screen.getByLabelText(/^退款金額/), { target: { value: '4000' } })
    fireEvent.change(screen.getByLabelText('退款日期'), { target: { value: '2026-12-19' } })
    fireEvent.change(screen.getByLabelText(/^帳號末五碼/), { target: { value: '12a3' } })
    expect(screen.getByLabelText(/^帳號末五碼/)).toHaveValue('123')
    expect(screen.getByText('要剛好 5 位數字')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '記錄退款' })).toBeDisabled()
    fireEvent.change(screen.getByLabelText(/^帳號末五碼/), { target: { value: '123456' } })
    expect(screen.getByLabelText(/^帳號末五碼/)).toHaveValue('12345')
    fireEvent.click(screen.getByRole('button', { name: '記錄退款' }))

    expect(await screen.findByText('傳 LINE 告訴業主已退款')).toBeInTheDocument()
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(JSON.parse(String(init.body))).toMatchObject({ method: 'transfer', accountLast5: '12345' })
    expect(screen.getByText(/轉帳退還至末五碼 12345/)).toBeInTheDocument()
  })

  it('hides the account field for cash refunds', () => {
    render(<ClientRefunds caseData={caseData} overview={overview({})} shareToken="" onChanged={() => {}} />, { wrapper })
    fireEvent.click(screen.getByRole('button', { name: '＋ 記錄退款' }))
    expect(screen.getByLabelText(/^帳號末五碼/)).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('退款方式'), { target: { value: 'cash' } })
    expect(screen.queryByLabelText(/^帳號末五碼/)).not.toBeInTheDocument()
  })

  it('deletes a refund with a reason and shows the deleted record', async () => {
    const fetchMock = vi.fn(() => Promise.resolve(jsonResponse(null, 204)))
    vi.stubGlobal('fetch', fetchMock)
    const deleted = { id: 1, refundId: 9, refundedOn: '2026-12-19', amount: 4000, method: 'cash' as const, note: '', reason: '金額打錯', deletedAt: '2026-12-19T03:00:00Z' }
    render(<Harness initial={overview({ refunds: [recorded], refundedTotal: 10000, refundable: 0 })} next={overview({ deletedRefunds: [deleted] })} />, { wrapper })
    expect(screen.getByText('溢收已全數退還')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '刪除' }))
    fireEvent.change(screen.getByLabelText('刪除原因'), { target: { value: '金額打錯' } })
    fireEvent.click(screen.getByRole('button', { name: '確認刪除' }))
    await waitFor(() => expect(screen.getByText('已刪除的退款 1 筆')).toBeInTheDocument())
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('/api/refunds/9/delete')
    expect(JSON.parse(String(init.body))).toEqual({ reason: '金額打錯' })
  })

  it('records the credit note and original invoice with a quick pick', async () => {
    const saved = { ...recorded, creditNoteNo: 'ZG-0001', originalInvoiceNo: 'AB-12345678' }
    const fetchMock = vi.fn(() => Promise.resolve(jsonResponse(saved)))
    vi.stubGlobal('fetch', fetchMock)
    render(<Harness initial={overview({ refunds: [recorded], invoiceNumbers: ['AB-12345678', 'CD-87654321'] })} next={overview({ refunds: [saved], invoiceNumbers: ['AB-12345678'] })} />, { wrapper })
    fireEvent.click(screen.getByRole('button', { name: '記折讓單號' }))
    fireEvent.change(screen.getByLabelText('折讓證明單號'), { target: { value: ' ZG-0001 ' } })
    fireEvent.click(screen.getByRole('button', { name: 'AB-12345678' }))
    expect(screen.getByLabelText('原發票號碼')).toHaveValue('AB-12345678')
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))

    expect(await screen.findByText('折讓證明單號 ZG-0001')).toBeInTheDocument()
    expect(screen.getByText('原發票 AB-12345678')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '改折讓單號' })).toBeInTheDocument()
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('/api/refunds/9')
    expect(init.method).toBe('PATCH')
    expect(JSON.parse(String(init.body))).toEqual({ creditNoteNo: 'ZG-0001', originalInvoiceNo: 'AB-12345678' })
  })
})
