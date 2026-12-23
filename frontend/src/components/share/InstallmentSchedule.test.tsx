import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { ShareInstallments } from '../../api/types.ts'
import { formatMoney } from '../../lib/format.ts'
import InstallmentSchedule from './InstallmentSchedule.tsx'

const planned: ShareInstallments = {
  planned: true,
  lines: [
    { name: '簽約', amount: 150000, status: 'pending' },
    { name: '木作完工', amount: 300000, status: 'pending', expected: { after: 'trade_done', trade: '木作' } },
    { name: '保固金', amount: 50000, status: 'pending', retention: true },
  ],
  paid: 0,
  thisTime: 0,
  after: 0,
}

const billing: ShareInstallments = {
  planned: false,
  current: 1,
  lines: [
    { name: '簽約', amount: 150000, status: 'paid', paidOn: '2026-12-01', paidAmount: 150000 },
    { name: '木作完工', amount: 300000, status: 'requested', dueOn: '2026-12-18' },
    { name: '保固金', amount: 50000, status: 'pending', retention: true },
  ],
  paid: 150000,
  thisTime: 300000,
  after: 50000,
}

function rows() {
  return within(screen.getByRole('region', { name: '付款分期' })).getAllByRole('listitem')
}

describe('InstallmentSchedule', () => {
  it('shows an unconfirmed plan as amounts, shares and billing timing without statuses', () => {
    render(<InstallmentSchedule plan={planned} today="2026-12-10" />)
    expect(screen.getByText(`共 3 期，合計 ${formatMoney(500000)}`)).toBeInTheDocument()
    const [first, second, third] = rows()
    expect(first).toHaveTextContent(`第 1 期簽約${formatMoney(150000)}30%`)
    expect(second).toHaveTextContent(`第 2 期木作完工木作完工後請款${formatMoney(300000)}60%`)
    expect(third).toHaveTextContent('保固期滿後請款')
    expect(screen.queryByText('未請款')).not.toBeInTheDocument()
    expect(screen.queryByText(/已付/)).not.toBeInTheDocument()
    expect(screen.getByText('金額會隨報價調整，以確認後為準。')).toBeInTheDocument()
  })

  it('marks this period and shows each period status', () => {
    render(<InstallmentSchedule plan={billing} today="2026-12-10" />)
    expect(screen.getByText(`已付 ${formatMoney(150000)}、這次 ${formatMoney(300000)}、還沒請款 ${formatMoney(50000)}`)).toBeInTheDocument()
    const [first, second, third] = rows()
    expect(first).toHaveTextContent('已付 12/1')
    expect(second).toHaveAttribute('aria-current', 'step')
    expect(within(second).getByText('本期')).toBeInTheDocument()
    expect(second).toHaveTextContent('待付款')
    expect(first).not.toHaveAttribute('aria-current')
    expect(third).toHaveTextContent('保留款')
    expect(screen.queryByText('金額會隨報價調整，以確認後為準。')).not.toBeInTheDocument()
  })

  it('leaves out this time once the period is paid, and summarises a confirmed quote', () => {
    const { unmount } = render(<InstallmentSchedule plan={{ ...billing, thisTime: 0, paid: 450000 }} />)
    expect(screen.getByText(`已付 ${formatMoney(450000)}、還沒請款 ${formatMoney(50000)}`)).toBeInTheDocument()
    unmount()
    render(<InstallmentSchedule plan={{ ...billing, current: undefined, after: 350000 }} />)
    expect(screen.getByText(`已付 ${formatMoney(150000)}、尚未付 ${formatMoney(350000)}`)).toBeInTheDocument()
    expect(screen.queryByText('本期')).not.toBeInTheDocument()
  })

  it('keeps the agreed percentages and notes what a change order added to a period', () => {
    const merged: ShareInstallments = {
      ...billing,
      current: undefined,
      lines: [
        { name: '簽約', amount: 160900, status: 'pending', changeOrders: [{ number: 1, amount: 52000 }] },
        { name: '木作進場', amount: 145200, status: 'pending' },
        { name: '完工驗收', amount: 108900, status: 'pending' },
      ],
    }
    render(<InstallmentSchedule plan={merged} today="2026-12-10" />)
    const [first, second] = rows()
    expect(within(first).getByText('30%：NT$ 108,900＋追加 NT$ 52,000')).toBeInTheDocument()
    expect(first).toHaveTextContent(`${formatMoney(160900)}30%`)
    expect(second).toHaveTextContent('40%')
    expect(screen.queryByText('39%')).not.toBeInTheDocument()
  })

  it('explains in one line why the periods add up to more than the quote, also before it is signed', () => {
    const gap = '報價 NT$ 2,765,000 ＋ 已簽變更單 NT$ 90,000 ＝ 各期合計 NT$ 2,855,000'
    const { unmount } = render(<InstallmentSchedule plan={{ ...planned, quoteGap: gap }} />)
    expect(screen.getByText(gap)).toBeInTheDocument()
    unmount()
    render(<InstallmentSchedule plan={planned} />)
    expect(screen.queryByText(/各期合計/)).toBeNull()
  })
})
