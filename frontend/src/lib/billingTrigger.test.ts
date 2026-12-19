import { describe, expect, it } from 'vitest'
import type { PaymentMilestone } from '../api/types.ts'
import { billingReadyLabel, billingReadyMilestones, combinedBillingWaitText, triggerSettingLabel } from './billingTrigger.ts'

const milestone: PaymentMilestone = {
  id: 1,
  caseId: 1,
  position: 1,
  name: '木作完成',
  amount: 300000,
  requestedAt: null,
  paidAt: null,
  paidRecordedAt: null,
  paidAmount: 0,
  receiptNo: '',
  status: 'pending',
  shareToken: '',
  adjustments: [],
}

describe('billing trigger labels', () => {
  it('names the trade and the day it finished', () => {
    const ready = { ...milestone, trigger: { kind: 'trade_done' as const, trade: '木作', metOn: '2026-12-03', ready: true } }
    expect(billingReadyLabel(ready)).toBe('可以請款：木作完成（木作完工 12/3）')
    expect(triggerSettingLabel(ready.trigger)).toBe('請款時機：木作完工，12/3 已達成')
    expect(billingReadyMilestones([milestone, ready, { ...ready, status: 'requested' }])).toEqual([ready])
  })

  it('names the trade start day', () => {
    const ready = { ...milestone, name: '木作進場', trigger: { kind: 'trade_start' as const, trade: '木作', metOn: '2026-12-08', ready: true } }
    expect(billingReadyLabel(ready)).toBe('可以請款：木作進場（木作進場 12/8）')
    expect(triggerSettingLabel({ kind: 'trade_start', trade: '油漆', ready: false })).toBe('請款時機：油漆進場')
  })

  it('names the quote confirmation for the first milestone', () => {
    const ready = { ...milestone, name: '簽約款', trigger: { kind: 'quote_confirmed' as const, metOn: '2026-12-04', ready: true } }
    expect(billingReadyLabel(ready)).toBe('可以請款：簽約款（業主確認報價 12/4）')
  })

  it('describes acceptance before it happens', () => {
    expect(triggerSettingLabel({ kind: 'accepted', ready: false })).toBe('請款時機：驗收完成')
  })
})

describe('combinedBillingWaitText', () => {
  const waiting = (id: number, ready: boolean): PaymentMilestone => ({ ...milestone, id, trigger: { kind: 'trade_done', trade: '木作', ready } })

  it('explains why 一起請款 is missing while fewer than two installments are billable', () => {
    expect(combinedBillingWaitText([waiting(1, false), waiting(2, false)])).toBe('一起請款：要等 2 期都到請款時機（木作完工）才會出現')
    expect(combinedBillingWaitText([waiting(1, true), waiting(2, false)])).toBe('一起請款：要等 2 期都到請款時機（木作完工）才會出現')
  })

  it('stays hidden when two are billable, when only one has a trigger, or when others are already requested', () => {
    expect(combinedBillingWaitText([waiting(1, true), waiting(2, true)])).toBe('')
    expect(combinedBillingWaitText([waiting(1, false), milestone])).toBe('')
    expect(combinedBillingWaitText([waiting(1, false), { ...waiting(2, false), status: 'requested' }])).toBe('')
  })
})
