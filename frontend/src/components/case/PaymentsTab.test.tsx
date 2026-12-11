import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Case, PaymentMilestone } from '../../api/types.ts'
import PaymentsTab from './PaymentsTab.tsx'

const caseData = { id: 4, name: '王宅', clientName: '王小姐', summary: { contractTotal: 100000, paidTotal: 0 } } as Case

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

describe('PaymentsTab milestone editor', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('removes a milestone and puts the balance on the last one', async () => {
    let saved: unknown = null
    vi.stubGlobal(
      'fetch',
      vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'PUT') {
          saved = JSON.parse(String(init.body))
          return Promise.resolve(jsonResponse({ milestones: [], suggested: [], designFees: [] }))
        }
        return Promise.resolve(
          jsonResponse({
            milestones: [],
            suggested: [
              { name: '簽約', amount: 30000 },
              { name: '中期', amount: 40000 },
              { name: '完工', amount: 30000 },
            ],
            designFees: [],
          }),
        )
      }),
    )
    render(<PaymentsTab caseData={caseData} onChanged={() => undefined} />)

    fireEvent.click(await screen.findByRole('button', { name: '刪除第 2 期' }))
    expect(screen.getByText(/合計 NT\$ 60,000/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '差額補到最後一期' }))
    expect((screen.getByLabelText('第 2 期金額') as HTMLInputElement).value).toBe('70000')
    expect(screen.queryByRole('button', { name: '差額補到最後一期' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '儲存節點' }))
    await vi.waitFor(() =>
      expect(saved).toEqual({
        milestones: [
          { name: '簽約', amount: 30000 },
          { name: '完工', amount: 70000 },
        ],
      }),
    )
  })

  it('adds a design fee and requests it on its own', async () => {
    const fee: PaymentMilestone = { id: 5, caseId: 7, position: 0, name: '丈量費', amount: 3000, requestedAt: null, paidAt: null, paidAmount: 0, receiptNo: '', status: 'pending', shareToken: '', adjustments: [] }
    let fees: PaymentMilestone[] = []
    const calls: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        const method = init?.method ?? 'GET'
        calls.push(`${method} ${url}`)
        if (method === 'POST' && url.endsWith('/design-fees')) {
          expect(JSON.parse(String(init?.body))).toEqual({ name: '丈量費', amount: 3000 })
          fees = [fee]
          return Promise.resolve(jsonResponse(fee, 201))
        }
        if (method === 'POST' && url.endsWith('/request')) {
          fees = [{ ...fee, status: 'requested', requestedAt: '2026-12-01T00:00:00Z', shareToken: 'tok' }]
          return Promise.resolve(jsonResponse(fees[0]))
        }
        if (url.endsWith('/link-opens')) {
          return Promise.resolve(jsonResponse([]))
        }
        return Promise.resolve(jsonResponse({ milestones: [], suggested: [], designFees: fees }))
      }),
    )
    render(<PaymentsTab caseData={caseData} onChanged={() => undefined} />)

    fireEvent.click(await screen.findByRole('button', { name: '新增' }))
    expect(screen.getByLabelText('名稱')).toHaveValue('丈量費')
    fireEvent.change(screen.getByLabelText('金額'), { target: { value: '3000' } })
    fireEvent.click(screen.getByRole('button', { name: '新增設計費' }))
    fireEvent.click(await screen.findByRole('button', { name: '請款' }))
    expect(await screen.findByText('請款通知連結')).toBeInTheDocument()
    expect(calls).toContain('POST /api/payments/5/request')
  })

  it('records the receipt number when marking paid and lets it be filled later', async () => {
    const fee: PaymentMilestone = { id: 5, caseId: 7, position: 0, name: '丈量費', amount: 3000, requestedAt: null, paidAt: null, paidAmount: 0, receiptNo: '', status: 'pending', shareToken: '', adjustments: [] }
    let fees: PaymentMilestone[] = [fee]
    const bodies: Record<string, unknown> = {}
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (init?.method === 'POST' && url.endsWith('/paid')) {
          bodies.paid = JSON.parse(String(init.body))
          fees = [{ ...fee, status: 'paid', paidAt: '2026-12-02T00:00:00Z', paidAmount: 3000 }]
          return Promise.resolve(jsonResponse(fees[0]))
        }
        if (init?.method === 'PUT' && url.endsWith('/receipt-no')) {
          bodies.receipt = JSON.parse(String(init.body))
          fees = [{ ...fees[0], receiptNo: 'AB-12345678' }]
          return Promise.resolve(jsonResponse(fees[0]))
        }
        if (url.endsWith('/link-opens')) {
          return Promise.resolve(jsonResponse([]))
        }
        return Promise.resolve(jsonResponse({ milestones: [], suggested: [], designFees: fees }))
      }),
    )
    render(<PaymentsTab caseData={caseData} onChanged={() => undefined} />)

    fireEvent.click(await screen.findByRole('button', { name: '記錄收款' }))
    fireEvent.click(screen.getByRole('button', { name: '確認收款' }))
    fireEvent.click(await screen.findByRole('button', { name: '填號碼' }))
    fireEvent.change(screen.getByLabelText('發票／收據號碼'), { target: { value: ' AB-12345678 ' } })
    fireEvent.click(screen.getByRole('button', { name: '儲存號碼' }))
    expect(await screen.findByText('發票／收據 AB-12345678')).toBeInTheDocument()
    expect(bodies.paid).toMatchObject({ paidAmount: 3000, receiptNo: '' })
    expect(bodies.receipt).toEqual({ receiptNo: 'AB-12345678' })
  })
})
