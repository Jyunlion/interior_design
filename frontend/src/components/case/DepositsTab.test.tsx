import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Case, Deposit } from '../../api/types.ts'
import DepositsTab from './DepositsTab.tsx'
import { findRowMenu, openRowMenu } from '../../test/rowMenu.ts'

const caseData = { id: 7, name: '王宅' } as Case

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

describe('DepositsTab', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('records a deposit to the building committee and marks a partial refund', async () => {
    let deposits: Deposit[] = []
    const requests: { method: string; url: string; body?: unknown }[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const method = init?.method ?? 'GET'
        const url = String(input)
        const body = init?.body ? JSON.parse(String(init.body)) : undefined
        requests.push({ method, url, body })
        if (method === 'POST' && url.endsWith('/deposits')) {
          const created: Deposit = { ...body, id: 1, caseId: 7, refundedOn: '', refundedAmount: 0, overdue: false, expenseId: null, createdAt: '' }
          deposits = [created]
          return Promise.resolve(jsonResponse(created, 201))
        }
        if (method === 'POST' && url.endsWith('/refund')) {
          deposits = deposits.map((d) => ({ ...d, ...body }))
          return Promise.resolve(jsonResponse(deposits[0]))
        }
        return Promise.resolve(jsonResponse(deposits))
      }),
    )
    const onChanged = vi.fn()
    render(<DepositsTab caseData={caseData} onChanged={onChanged} />)

    fireEvent.click(await screen.findByRole('button', { name: '記一筆押金' }))
    expect(screen.getByRole('button', { name: '管委會' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.change(screen.getByLabelText('金額（NT$）'), { target: { value: '30,000' } })
    fireEvent.change(screen.getByLabelText('付款日'), { target: { value: '2026-11-20' } })
    fireEvent.change(screen.getByLabelText(/預計退還日/), { target: { value: '2026-11-01' } })
    expect(screen.getByText('預計退還日不能早於付款日')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '儲存' })).toBeDisabled()
    fireEvent.change(screen.getByLabelText(/預計退還日/), { target: { value: '2027-01-31' } })
    fireEvent.change(screen.getByLabelText('備註（選填）'), { target: { value: '裝修保證金' } })
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))

    await screen.findByRole('button', { name: '標記已退' })
    expect(requests.find((r) => r.method === 'POST' && r.url.endsWith('/deposits'))?.body).toEqual({
      payee: '管委會',
      amount: 30000,
      paidOn: '2026-11-20',
      expectedRefundOn: '2027-01-31',
      note: '裝修保證金',
    })

    fireEvent.click(screen.getByRole('button', { name: '標記已退' }))
    fireEvent.change(screen.getByLabelText('退還日'), { target: { value: '2026-11-30' } })
    fireEvent.change(screen.getByLabelText('實退金額（NT$）'), { target: { value: '28000' } })
    expect(screen.getByText(/少退/)).toHaveTextContent('2,000')
    fireEvent.click(screen.getByRole('button', { name: '確定已退' }))

    const offer = await screen.findByLabelText('押金被扣提示')
    expect(offer).toHaveTextContent('被扣 NT$ 2,000，記成支出？')
    expect(screen.getAllByRole('button', { name: '記成支出' })).toHaveLength(1)
    expect(requests.find((r) => r.url.endsWith('/refund'))?.body).toEqual({ refundedOn: '2026-11-30', refundedAmount: 28000 })
    expect(onChanged).toHaveBeenCalled()

    fireEvent.click(within(offer).getByRole('button', { name: '記成支出' }))
    expect(screen.queryByLabelText('押金被扣提示')).toBeNull()
    expect((screen.getByLabelText('金額（NT$）') as HTMLInputElement).value).toBe('2000')
    expect((screen.getByLabelText('付給誰') as HTMLInputElement).value).toBe('管委會')
    expect((screen.getByLabelText('日期') as HTMLInputElement).value).toBe('2026-11-30')
  })

  it('lets the designer dismiss the withheld expense offer after a partial refund', async () => {
    const open: Deposit = { id: 2, caseId: 7, payee: '房東', amount: 20000, paidOn: '2026-11-20', expectedRefundOn: '', note: '', refundedOn: '', refundedAmount: 0, overdue: false, expenseId: null, createdAt: '' }
    let deposits: Deposit[] = [open]
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const body = init?.body ? JSON.parse(String(init.body)) : undefined
        if (init?.method === 'POST' && String(input).endsWith('/refund')) {
          deposits = [{ ...open, ...body }]
          return Promise.resolve(jsonResponse(deposits[0]))
        }
        return Promise.resolve(jsonResponse(deposits))
      }),
    )
    render(<DepositsTab caseData={caseData} onChanged={() => {}} />)

    fireEvent.click(await screen.findByRole('button', { name: '標記已退' }))
    fireEvent.change(screen.getByLabelText('退還日'), { target: { value: '2026-11-30' } })
    fireEvent.change(screen.getByLabelText('實退金額（NT$）'), { target: { value: '19000' } })
    fireEvent.click(screen.getByRole('button', { name: '確定已退' }))
    fireEvent.click(within(await screen.findByLabelText('押金被扣提示')).getByRole('button', { name: '不用' }))
    expect(screen.queryByLabelText('押金被扣提示')).toBeNull()
    expect(screen.getByRole('button', { name: '記成支出' })).toBeInTheDocument()
  })

  it('offers no expense after a full refund', async () => {
    const open: Deposit = { id: 2, caseId: 7, payee: '房東', amount: 20000, paidOn: '2026-11-20', expectedRefundOn: '', note: '', refundedOn: '', refundedAmount: 0, overdue: false, expenseId: null, createdAt: '' }
    let deposits: Deposit[] = [open]
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const body = init?.body ? JSON.parse(String(init.body)) : undefined
        if (init?.method === 'POST' && String(input).endsWith('/refund')) {
          deposits = [{ ...open, ...body }]
          return Promise.resolve(jsonResponse(deposits[0]))
        }
        return Promise.resolve(jsonResponse(deposits))
      }),
    )
    render(<DepositsTab caseData={caseData} onChanged={() => {}} />)

    fireEvent.click(await screen.findByRole('button', { name: '標記已退' }))
    fireEvent.change(screen.getByLabelText('退還日'), { target: { value: '2026-11-30' } })
    fireEvent.click(screen.getByRole('button', { name: '確定已退' }))
    await waitFor(() => expect(screen.queryByRole('button', { name: '確定已退' })).toBeNull())
    expect(within(openRowMenu({ about: '房東' })).getByRole('menuitem', { name: '取消已退' })).toBeEnabled()
    expect(screen.queryByLabelText('押金被扣提示')).toBeNull()
  })

  it('records the withheld part of a refunded deposit as one case expense', async () => {
    const refunded: Deposit = { id: 3, caseId: 7, payee: '管委會', amount: 30000, paidOn: '2026-11-20', expectedRefundOn: '', note: '裝修保證金', refundedOn: '2026-12-01', refundedAmount: 25000, overdue: false, expenseId: null, createdAt: '' }
    let deposits: Deposit[] = [refunded]
    const requests: { method: string; url: string; body?: unknown }[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const method = init?.method ?? 'GET'
        const url = String(input)
        const body = init?.body ? JSON.parse(String(init.body)) : undefined
        requests.push({ method, url, body })
        if (method === 'POST' && url.endsWith('/deposits/3/expense')) {
          deposits = [{ ...refunded, expenseId: 40 }]
          return Promise.resolve(jsonResponse(deposits[0], 201))
        }
        return Promise.resolve(jsonResponse(deposits))
      }),
    )
    const onChanged = vi.fn()
    render(<DepositsTab caseData={caseData} onChanged={onChanged} />)

    fireEvent.click(await screen.findByRole('button', { name: '記成支出' }))
    expect((screen.getByLabelText('金額（NT$）') as HTMLInputElement).value).toBe('5000')
    expect((screen.getByLabelText('付給誰') as HTMLInputElement).value).toBe('管委會')
    expect((screen.getByLabelText('工種（選填）') as HTMLInputElement).value).toBe('其他')
    expect((screen.getByLabelText('日期') as HTMLInputElement).value).toBe('2026-12-01')
    expect((screen.getByLabelText('備註（選填）') as HTMLInputElement).value).toBe('押金被扣（裝修保證金）')
    fireEvent.change(screen.getByLabelText('備註（選填）'), { target: { value: '押金被扣（地板刮傷）' } })
    fireEvent.click(screen.getByRole('button', { name: '記成支出' }))

    expect(await screen.findByText('已記成支出')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '記成支出' })).toBeNull()
    expect(requests.find((r) => r.url.endsWith('/deposits/3/expense'))?.body).toEqual({
      spentOn: '2026-12-01',
      payee: '管委會',
      trade: '其他',
      amount: 5000,
      note: '押金被扣（地板刮傷）',
      paid: true,
      paidOn: '2026-12-01',
      photoIds: [],
      reimbursable: false,
      expectedPayOn: '',
      invoiceNo: '',
    })
    expect(onChanged).toHaveBeenCalled()
  })

  it('offers no expense action for a deposit refunded in full', async () => {
    const deposit: Deposit = { id: 1, caseId: 7, payee: '房東', amount: 20000, paidOn: '2026-11-20', expectedRefundOn: '', note: '', refundedOn: '2026-12-01', refundedAmount: 20000, overdue: false, expenseId: null, createdAt: '' }
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse([deposit]))))
    render(<DepositsTab caseData={caseData} onChanged={() => {}} />)
    await findRowMenu('房東')
    expect(screen.queryByRole('button', { name: '記成支出' })).toBeNull()
  })

  it('lets the designer type another payee', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse([]))))
    render(<DepositsTab caseData={caseData} onChanged={() => {}} />)
    fireEvent.click(await screen.findByRole('button', { name: '記一筆押金' }))
    fireEvent.click(screen.getByRole('button', { name: '其他' }))
    fireEvent.change(screen.getByLabelText('金額（NT$）'), { target: { value: '5000' } })
    expect(screen.getByRole('button', { name: '儲存' })).toBeDisabled()
    fireEvent.change(screen.getByLabelText('對象名稱'), { target: { value: '停車場' } })
    expect(screen.getByRole('button', { name: '儲存' })).toBeEnabled()
  })

  it('reminds to fill the expected refund date once the case is accepted', async () => {
    const deposit: Deposit = { id: 1, caseId: 7, payee: '管委會', amount: 30000, paidOn: '2026-11-20', expectedRefundOn: '', note: '', refundedOn: '', refundedAmount: 0, overdue: false, expenseId: null, createdAt: '' }
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse([deposit, { ...deposit, id: 2, expectedRefundOn: '2027-01-31' }]))))
    const { unmount } = render(<DepositsTab caseData={caseData} onChanged={() => {}} />)
    await screen.findAllByRole('button', { name: '標記已退' })
    expect(screen.queryByText(/還沒填預計退還日/)).toBeNull()
    unmount()

    render(<DepositsTab caseData={{ ...caseData, acceptedAt: '2026-12-10T02:00:00Z' }} onChanged={() => {}} />)
    expect(await screen.findByText('已驗收，1 筆押金還沒填預計退還日，補上才會提醒你去要。')).toBeInTheDocument()
  })
})
