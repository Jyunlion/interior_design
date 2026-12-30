import { describe, expect, it } from 'vitest'
import type { BillingReadyMilestone, Receivable, ReceivablesOverview } from '../api/types.ts'
import { afterPayment, howLongText, lastContactLines, owedGroups, receivableReminder, sumOf, unaskedRows, unreportedDue } from './moneyDue.ts'
import { barPercent, trendPeak } from './monthTrend.ts'

const receivable = (id: number, caseId: number, part: Partial<Receivable> = {}): Receivable => ({
  milestoneId: id, caseId, caseName: `案${caseId}`, name: `第 ${id} 期`, amount: 100, requestedAt: '2026-12-01T00:00:00Z', daysOutstanding: 5, status: 'requested', dueOn: '2026-12-08', ...part,
})
const ready = (id: number, caseId: number): BillingReadyMilestone => ({ milestoneId: id, caseId, caseName: `案${caseId}`, clientName: '', name: `第 ${id} 期`, amount: 200, metOn: '2026-12-10', triggerKind: 'accepted' })

describe('owedGroups', () => {
  it('puts the longest overdue first, then the nearest deadline, the default one included', () => {
    const groups = owedGroups([
      receivable(1, 1, { dueOn: '2026-12-27' }),
      receivable(2, 1, { daysOverdue: 1, dueOn: '2026-12-19' }),
      receivable(3, 2, { dueOn: '2027-01-05' }),
      receivable(4, 3, { daysOverdue: 9, dueOn: '2026-12-11', transferReported: true, reportedAmount: 60 }),
      receivable(5, 4, { dueOn: '2026-12-22' }),
    ])
    expect(groups.map(({ anchor, items }) => [anchor, items.map(({ milestoneId }) => milestoneId), sumOf(items)])).toEqual([
      ['overdue', [4, 2], 200],
      ['waiting', [5, 1, 3], 300],
    ])
    expect(owedGroups([])).toEqual([])
  })

  it('adds up what one client still has to pay without what they already reported', () => {
    const owed = [receivable(1, 1), receivable(2, 1, { transferReported: true, reportedAmount: 60 }), receivable(3, 1, { transferReported: true }), receivable(4, 2)]
    expect(unreportedDue(owed, 1)).toBe(140)
  })

  it('says how long, by when and the last contact', () => {
    const late = receivable(1, 1, { daysOverdue: 9, dueOn: '2026-12-11', lastOpenedAt: '2026-12-12T02:00:00Z', lastRemindedAt: '2026-12-15T02:00:00Z', remindCount: 2 })
    expect([howLongText(late, '2026-12-20'), ...lastContactLines(late)]).toEqual(['逾期 9 天', expect.stringMatching(/12\/12 看過$/), expect.stringMatching(/12\/15 催過 2 次$/)])
    const soon = receivable(2, 1, { dueOn: '2026-12-22' })
    expect([howLongText(soon, '2026-12-20'), howLongText(soon, '2026-12-22'), ...lastContactLines(soon)]).toEqual(['剩 2 天', '今天到期', '業主還沒打開連結'])
  })

  it('reminds before the deadline with the request text and after it with the overdue text', () => {
    const soon = receivable(2, 1, { dueOn: '2026-12-22', shareToken: 'tok', amount: 60, paidAmount: 40 })
    expect(receivableReminder(soon, null)).toMatch(/第 2 期 NT\$ 100 已收到 NT\$ 40，謝謝您！尚待付款 NT\$ 60，請於 12\/22.*前付款，明細請看連結：\n.*\/s\/tok$/)
    expect(receivableReminder({ ...soon, daysOverdue: 3 }, null)).toContain('原訂付款期限 12/22')
  })
})

describe('afterPayment', () => {
  const overview = { receivables: [receivable(1, 1, { daysOverdue: 3, status: 'overdue' }), receivable(2, 2)], outstanding: 200, overdue: 100 } as ReceivablesOverview
  it('drops a settled installment and keeps the shortfall of a part paid one', () => {
    const settled = afterPayment(overview, { id: 1, amount: 100, paidAmount: 100, status: 'paid' })
    expect([settled.receivables.length, settled.outstanding, settled.overdue]).toEqual([1, 100, 0])
    const part = afterPayment(overview, { id: 1, amount: 100, paidAmount: 30, status: 'overdue' })
    expect([part.receivables[0].amount, part.receivables[0].paidAmount, part.outstanding, part.overdue]).toEqual([70, 30, 170, 70])
  })
})

describe('unaskedRows', () => {
  it('lists what can be billed per case with due retention, then advances', () => {
    const rows = unaskedRows({
      billingReady: [ready(5, 3)],
      retentionDue: [{ milestoneId: 6, caseId: 3, caseName: '案3', name: '保固金', amount: 50, retentionMonths: 12, dueOn: '2026-12-01' }],
      unbilledAdvances: [{ caseId: 1, caseName: '案1', count: 2, amount: 70 }],
    })
    expect(rows.map(({ kind, caseId, amount, to }) => [kind, caseId, amount, to])).toEqual([
      ['billable', 3, 250, '/cases/3?tab=payments#billing-due'],
      ['advance', 1, 70, '/cases/1?tab=payments'],
    ])
  })
})

describe('month trend', () => {
  it('draws every month against the largest amount, keeps small ones visible and refunds flat', () => {
    const peak = trendPeak([{ month: '2026-11', received: -500, spent: 1000 }, { month: '2026-12', received: 4000, spent: 0 }])
    expect(peak).toBe(4000)
    expect([4000, 1000, 10, 0, -500].map((amount) => barPercent(amount, peak))).toEqual([100, 25, 2, 0, 0])
    expect(barPercent(0, trendPeak([]))).toBe(0)
  })
})
