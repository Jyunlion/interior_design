import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { ClientRefund, Settlement } from '../api/types.ts'
import SettlementStatement from './SettlementStatement.tsx'

const overpaid: Settlement = {
  quote: { version: 1, subtotal: 100000, discount: 0, total: 100000 },
  changes: [{ number: 1, title: '取消壁紙', total: -10000, decidedOn: '2026-12-01' }],
  addedTotal: 0,
  deductedTotal: -10000,
  contractTotal: 90000,
  payments: [{ name: '工程款', amount: 100000, paidAmount: 100000, paidOn: '2026-12-01', receiptNo: '', retentionMonths: 0 }],
  paidTotal: 100000,
  balance: -10000,
  retention: [],
  retentionHeld: 0,
  dueNow: -10000,
  designFees: [],
  designFeeTotal: 0,
  designPaidTotal: 0,
  designBalance: 0,
}

function refund(id: number, amount: number): ClientRefund {
  return { id, caseId: 1, refundedOn: '2026-12-19', amount, method: 'transfer', note: '', createdAt: '2026-12-19T02:00:00Z' }
}

const overpaidNote = '多收的款項會再與您確認退還或抵扣方式'

describe('SettlementStatement refunds', () => {
  it('keeps the overpaid note when nothing is refunded', () => {
    render(<SettlementStatement settlement={overpaid} />)
    expect(screen.getByText('溢收金額')).toBeInTheDocument()
    expect(screen.getByText(overpaidNote)).toBeInTheDocument()
  })

  it('lists refunds and what is still owed back', () => {
    render(<SettlementStatement settlement={overpaid} refunds={[refund(1, 4000)]} />)
    expect(screen.getByText('已退款')).toBeInTheDocument()
    expect(screen.getByText('2026/12/19 轉帳退還')).toBeInTheDocument()
    expect(screen.getByText('NT$ 4,000')).toBeInTheDocument()
    expect(screen.getByText('尚未退還')).toBeInTheDocument()
    expect(screen.getByText('NT$ 6,000')).toBeInTheDocument()
    expect(screen.getByText(overpaidNote)).toBeInTheDocument()
  })

  it('drops the overpaid note once fully refunded', () => {
    render(<SettlementStatement settlement={overpaid} refunds={[refund(1, 4000), refund(2, 6000)]} />)
    expect(screen.getAllByText('已退款')).toHaveLength(2)
    expect(screen.getByText('溢收已全數退還')).toBeInTheDocument()
    expect(screen.queryByText(overpaidNote)).not.toBeInTheDocument()
    expect(screen.queryByText('尚未退還')).not.toBeInTheDocument()
  })
})
