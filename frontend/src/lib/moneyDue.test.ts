import { describe, expect, it } from 'vitest'
import type { BillingReadyMilestone, Receivable } from '../api/types.ts'
import { foldCollectRows, moneyToCollect } from './moneyDue.ts'
import { barPercent, monthName, trendPeak } from './monthTrend.ts'

const receivable = (id: number, caseId: number, part: Partial<Receivable> = {}): Receivable => ({
  milestoneId: id, caseId, caseName: `案${caseId}`, name: `第 ${id} 期`, amount: 100, requestedAt: '2026-12-01T00:00:00Z', daysOutstanding: 5, status: 'requested', ...part,
})
const ready = (id: number, caseId: number): BillingReadyMilestone => ({ milestoneId: id, caseId, caseName: `案${caseId}`, clientName: '', name: `第 ${id} 期`, amount: 200, metOn: '2026-12-10', triggerKind: 'accepted' })

describe('moneyToCollect', () => {
  it('groups by case in the order she acts: overdue, reported, billable with due retention, advances', () => {
    const { rows, waiting } = moneyToCollect({
      receivables: [
        receivable(1, 1, { status: 'overdue', daysOverdue: 3 }),
        receivable(2, 1, { status: 'overdue', daysOverdue: 1 }),
        receivable(3, 2, { status: 'overdue', daysOverdue: 9, transferReported: true, reportedAmount: 60 }),
        receivable(4, 3),
      ],
      billingReady: [ready(5, 3)],
      retentionDue: [{ milestoneId: 6, caseId: 3, caseName: '案3', name: '保固金', amount: 50, retentionMonths: 12, dueOn: '2026-12-01' }],
      unbilledAdvances: [{ caseId: 1, caseName: '案1', count: 2, amount: 70 }],
    })
    expect(rows.map(({ kind, caseId, amount, to }) => [kind, caseId, amount, to])).toEqual([
      ['overdue', 1, 200, '/cases/1?tab=payments#payment-1'],
      ['reported', 2, 60, '/cases/2?tab=payments#payment-3'],
      ['billable', 3, 250, '/cases/3?tab=payments#billing-due'],
      ['advance', 1, 70, '/cases/1?tab=payments'],
    ])
    expect(waiting.map(({ milestoneId }) => milestoneId)).toEqual([4])
  })

  it('never hides money that is late or reported, and folds the calmer rows after three', () => {
    const receivables = [1, 2, 3, 4, 5].map((id) => receivable(id, id, { status: 'overdue', daysOverdue: 2 }))
    const billingReady = [6, 7, 8, 9, 10].map((id) => ready(id, id))
    const { rows } = moneyToCollect({ receivables, billingReady, retentionDue: [] })
    expect(foldCollectRows(rows).first).toHaveLength(8)
    expect(foldCollectRows(rows).hidden).toBe(2)
    expect(foldCollectRows(rows.slice(0, 9)).hidden).toBe(0)
  })
})

describe('month trend', () => {
  it('draws every month against the largest amount, keeps small ones visible and refunds flat', () => {
    const peak = trendPeak([{ month: '2026-11', received: -500, spent: 1000 }, { month: '2026-12', received: 4000, spent: 0 }])
    expect(peak).toBe(4000)
    expect([4000, 1000, 10, 0, -500].map((amount) => barPercent(amount, peak))).toEqual([100, 25, 2, 0, 0])
    expect(barPercent(0, trendPeak([]))).toBe(0)
    expect(monthName('2026-09')).toBe('9 月')
  })
})
