import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { ShareInstallments } from '../../api/types.ts'
import { formatMoney } from '../../lib/format.ts'
import QuoteNextSteps from './QuoteNextSteps.tsx'

const plan: ShareInstallments = {
  planned: false,
  lines: [
    { name: '訂金', amount: 50000, status: 'paid', paidOn: '2026-12-01', paidAmount: 50000 },
    { name: '開工款', amount: 150000, status: 'pending', expected: { on: '2027-01-05' } },
    { name: '保固金', amount: 20000, status: 'pending', retention: true },
  ],
  paid: 50000,
  thisTime: 0,
  after: 170000,
}

describe('QuoteNextSteps', () => {
  it('lists the start date, the first unpaid period and when it is requested', () => {
    render(<QuoteNextSteps startOn="2027-01-05" installments={plan} today="2026-12-15" />)
    const card = screen.getByRole('region', { name: '接下來' })
    expect(card).toHaveTextContent('預計 2027/1/5 開工')
    expect(card).toHaveTextContent(`開工款 ${formatMoney(150000)}：預計 1 月上旬請款，請款時會傳請款連結給您`)
    expect(card).not.toHaveTextContent('訂金')
  })

  it('says the period is already requested with its deadline', () => {
    const requested = { ...plan, lines: [{ name: '開工款', amount: 150000, status: 'requested' as const, dueOn: '2026-12-20' }] }
    render(<QuoteNextSteps installments={requested} today="2026-12-15" />)
    const card = screen.getByRole('region', { name: '接下來' })
    expect(card).toHaveTextContent('開工日期設計師會再和您確認')
    expect(card).toHaveTextContent('已請款，請在 2026/12/20 前付款')
  })

  it('hides once construction has started', () => {
    render(<QuoteNextSteps startOn="2026-12-01" installments={plan} today="2026-12-15" />)
    expect(screen.queryByRole('region', { name: '接下來' })).not.toBeInTheDocument()
  })
})
