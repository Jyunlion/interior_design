import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import type { Case, PaymentMilestone, Payments } from '../../api/types.ts'
import PaymentStory from './PaymentStory.tsx'

const stage = (id: number, name: string, amount: number, extra: Partial<PaymentMilestone> = {}): PaymentMilestone => ({
  id, caseId: 4, position: id, name, amount, requestedAt: null, paidAt: null, paidRecordedAt: null, paidAmount: 0, receiptNo: '', status: 'pending', shareToken: '', adjustments: [], ...extra,
})

const requestedAt = '2026-12-01T00:00:00Z'
const signing = stage(1, '簽約款', 30000, { status: 'paid', requestedAt, paidAt: requestedAt, paidAmount: 30000 })
const plumbing = stage(2, '水電款', 40000, { status: 'overdue', requestedAt, dueOn: '2026-12-05', shareToken: 'tok' })
const woodwork = stage(3, '木作款', 20000)
const closing = stage(4, '尾款', 10000)
const designFee = stage(9, '設計費', 50000, { kind: 'design', status: 'partial', requestedAt, paidAmount: 20000 })

const caseData = { id: 4, name: '王宅', summary: { contractTotal: 100000, paidTotal: 30000 } } as Case

function show(payments: Partial<Payments>, focus: { ready?: PaymentMilestone[]; next?: PaymentMilestone; confirmed?: boolean } = {}) {
  const loaded = { milestones: [], suggested: [], designFees: [], advances: [], unbilledAdvances: [], ...payments } as unknown as Payments
  render(
    <MemoryRouter initialEntries={['/cases/4?tab=payments']}>
      <PaymentStory caseData={caseData} payments={loaded} confirmed={focus.confirmed ?? true} ready={focus.ready ?? []} next={focus.next} today="2026-12-08" />
    </MemoryRouter>,
  )
}

const words = (element: HTMLElement) => element.textContent?.replaceAll('\u00a0', ' ')

describe('the story of what a case has collected', () => {
  it('tells what came in, what can be billed and what the client owes, each leading to its stage', () => {
    show({ milestones: [signing, plumbing, woodwork, closing], designFees: [designFee] }, { ready: [woodwork] })
    const story = screen.getByRole('region', { name: '收款進度' })
    expect(words(story)).toContain('已收工程款NT$ 30,00030%／合約 NT$ 100,000')
    expect(within(story).getByRole('img', { name: '工程款各期：第 1 期已收、第 2 期已請款、第 3 期可以請、第 4 期還沒到' })).toBeInTheDocument()
    expect(within(story).getByRole('link', { name: /^現在可以請\s?NT\$\s20,000\s?木作款$/ })).toHaveAttribute('href', '/cases/4?tab=payments#payment-3')
    const owed = within(story).getByRole('link', { name: /^業主還沒付\s?NT\$\s70,000/ })
    expect(owed).toHaveAttribute('href', '/cases/4?tab=payments#payment-2')
    expect(owed).toHaveTextContent('逾期 3 天')
  })

  it('shows the next stage and no debt while nothing is ready', () => {
    show({ milestones: [signing, closing] }, { next: closing })
    expect(screen.getByRole('link', { name: /^下一期\s?NT\$\s10,000\s?尾款/ })).toBeInTheDocument()
    expect(screen.getByText('沒有欠款')).toBeInTheDocument()
  })

  it('follows the design fee until the quote is confirmed', () => {
    show({ milestones: [woodwork], designFees: [designFee] }, { confirmed: false })
    expect(words(screen.getByRole('region', { name: '收款進度' }))).toContain('已收設計費NT$ 20,00040%／共 NT$ 50,000')
  })

  it('is not shown without any stage', () => {
    show({ milestones: [] })
    expect(screen.queryByRole('region')).toBeNull()
  })
})
