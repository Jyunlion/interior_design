import { render, screen, within } from '@testing-library/react'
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

  it('labels the overpaid section 溢收 with a positive amount instead of a negative 尾款', () => {
    render(<SettlementStatement settlement={overpaid} />)
    expect(screen.getByRole('heading', { name: '四、溢收' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: '四、尾款' })).not.toBeInTheDocument()
    expect(screen.getByText('已收 − 結算工程總價')).toBeInTheDocument()
    const section = screen.getByRole('heading', { name: '四、溢收' }).closest('section') as HTMLElement
    expect(within(section).queryByText('-NT$ 10,000')).not.toBeInTheDocument()
    expect(within(section).getAllByText('NT$ 10,000')).toHaveLength(2)
  })

  it('keeps 四、尾款 when the client still owes money', () => {
    render(<SettlementStatement settlement={{ ...overpaid, balance: 5000, dueNow: 5000 }} />)
    expect(screen.getByRole('heading', { name: '四、尾款' })).toBeInTheDocument()
    expect(screen.getByText('結算工程總價 − 已收')).toBeInTheDocument()
  })

  it('shows the last five digits of the account a transfer went to', () => {
    render(<SettlementStatement settlement={overpaid} refunds={[{ ...refund(1, 4000), accountLast5: '12345' }]} />)
    expect(screen.getByText('2026/12/19 轉帳退還至末五碼 12345')).toBeInTheDocument()
  })

  it('drops the overpaid note once fully refunded', () => {
    render(<SettlementStatement settlement={overpaid} refunds={[refund(1, 4000), refund(2, 6000)]} />)
    expect(screen.getAllByText('已退款')).toHaveLength(2)
    expect(screen.getByText('溢收已全數退還')).toBeInTheDocument()
    expect(screen.queryByText(overpaidNote)).not.toBeInTheDocument()
    expect(screen.queryByText('尚未退還')).not.toBeInTheDocument()
  })

  it('lists the design credit inside the construction contract', () => {
    const quote = { version: 1, subtotal: 1000000, discount: 20000, designCredit: 50000, tax: 46500, total: 976500 }
    render(<SettlementStatement settlement={{ ...overpaid, quote }} />)
    expect(screen.getByText('設計費折抵').closest('.statement__row')).toHaveTextContent('-NT$ 50,000')
    expect(screen.getByText('優惠折扣').closest('.statement__row')).toHaveTextContent('-NT$ 20,000')
  })
})
