import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { PaymentMilestone } from '../../api/types.ts'
import PaymentView from './PaymentView.tsx'

const caseInfo = { name: '王宅', address: '', clientName: '王先生' }

const requested: PaymentMilestone = {
  id: 1,
  caseId: 1,
  position: 1,
  name: '第 2 期',
  amount: 400000,
  requestedAt: '2026-12-11T02:00:00Z',
  dueOn: '2026-12-18',
  paidAt: null,
  paidRecordedAt: null,
  paidAmount: 0,
  receiptNo: '',
  status: 'requested',
  shareToken: 'pay',
  adjustments: [],
}

describe('PaymentView', () => {
  it('asks the client to pay by the due date', () => {
    render(<PaymentView payment={requested} caseInfo={caseInfo} />)
    expect(screen.getByText('請於 12/18（五）前付款')).toBeTruthy()
  })

  it('reminds politely once overdue', () => {
    render(<PaymentView payment={{ ...requested, status: 'overdue' }} caseInfo={caseInfo} />)
    expect(screen.getByText('付款期限為 12/18（五），若已匯款請告知設計師，謝謝您')).toBeTruthy()
  })

  it('drops the deadline once paid', () => {
    render(
      <PaymentView
        payment={{ ...requested, dueOn: undefined, status: 'paid', paidAt: '2026-12-15T02:00:00Z', paidAmount: 400000 }}
        caseInfo={caseInfo}
      />,
    )
    expect(screen.queryByText(/前付款/)).toBeNull()
  })

  it('thanks the client for a part payment and shows what is still due with the receipt', () => {
    render(
      <PaymentView
        payment={{ ...requested, status: 'partial', paidAmount: 300000, payments: [{ id: 1, paidOn: '2026-12-15', amount: 300000, receiptNo: 'AB-1' }] }}
        caseInfo={caseInfo}
      />,
    )
    expect(screen.getByText('已收到您 NT$ 300,000，謝謝您！本期尚待付款 NT$ 100,000。')).toBeTruthy()
    expect(screen.getByText('部分收款')).toBeTruthy()
    expect(screen.getByRole('region', { name: '收款收據' })).toHaveTextContent('收款日期 2026/12/15')
    expect(screen.getByText('（NT$ 300,000）')).toBeTruthy()
  })
})
