import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Case, Payments } from '../../api/types.ts'
import PaymentsTab from './PaymentsTab.tsx'

const caseData = { id: 4, name: '王宅', clientName: '王小姐', summary: { contractTotal: 1029000, confirmedQuoteTotal: 1029000, paidTotal: 0 } } as Case
const signed = { milestones: [], suggested: [{ name: '尾款', amount: 1029000, percentMilli: 100000 }], designFees: [], advances: [], unbilledAdvances: [], splitBase: { total: 1029000, basis: 'contract', signedVersion: 1, finalPayment: 1029000 } } as unknown as Payments
const quotes = [{ id: 7, version: 1, status: 'confirmed', terms: '簽約 30%、木作 40%、完工 30%', items: [{ trade: '木作', amount: 1000000 }] }]

function show(payments: Payments) {
  const saved: unknown[] = []
  vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    if (init?.method === 'PUT') {
      const { milestones } = JSON.parse(String(init.body)) as { milestones: { name: string; amount: number }[] }
      saved.push(milestones)
      const trigger = { kind: 'settled', metOn: '2026-12-20', ready: true, settled: true }
      return Promise.resolve(Response.json({ ...payments, splitBase: { total: 1029000, basis: 'contract' }, milestones: milestones.map((m, index) => ({ id: index + 1, caseId: 4, position: index, requestedAt: null, paidAt: null, paidAmount: 0, receiptNo: '', status: 'pending', shareToken: '', adjustments: [], ...m, trigger })) }))
    }
    return Promise.resolve(Response.json(url.endsWith('/quotes') ? quotes : url.endsWith('/payments') ? payments : []))
  }))
  render(<PaymentsTab caseData={caseData} onChanged={() => undefined} />, { wrapper: MemoryRouter })
  return saved
}

describe('installments set after the settlement was signed', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('starts on billing the whole final payment, and one save makes it ready to bill', async () => {
    const saved = show(signed)
    const atOnce = await screen.findByRole('button', { name: /尾款一次請\s*NT\$\s1,029,000/ })
    expect(atOnce).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByLabelText('第 1 期金額')).toBeNull()
    expect(screen.queryByText(/報價條款寫的分期/)).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: '儲存節點' }))
    expect(await screen.findByRole('button', { name: /^請款.*NT\$\s1,029,000/ })).toBeInTheDocument()
    expect(saved).toEqual([[{ name: '尾款', amount: 1029000, percentMilli: 100000 }]])
  })

  it('keeps the other splits one tap away, and goes back in one tap', async () => {
    show(signed)
    const atOnce = await screen.findByRole('button', { name: /尾款一次請/ })
    fireEvent.click(screen.getByRole('button', { name: '3 期 30/40/30' }))
    expect(await screen.findByLabelText('第 3 期金額')).toHaveValue('308700')
    expect(atOnce).toHaveAttribute('aria-pressed', 'false')

    fireEvent.click(atOnce)
    expect(atOnce).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByLabelText('第 1 期金額')).toBeNull()
  })

  it('is not there while no settlement is signed', async () => {
    show({ ...signed, suggested: [{ name: '簽約', amount: 500000 }, { name: '完工', amount: 529000 }], splitBase: { total: 1029000, basis: 'contract', signedVersion: 1 } } as Payments)
    expect(await screen.findByLabelText('第 2 期金額')).toHaveValue('529000')
    expect(screen.queryByText('尾款一次請')).toBeNull()
  })
})
