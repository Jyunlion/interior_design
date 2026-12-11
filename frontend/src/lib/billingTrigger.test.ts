import { describe, expect, it } from 'vitest'
import type { PaymentMilestone } from '../api/types.ts'
import { billingReadyLabel, billingReadyMilestones, triggerSettingLabel } from './billingTrigger.ts'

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

  it('describes acceptance before it happens', () => {
    expect(triggerSettingLabel({ kind: 'accepted', ready: false })).toBe('請款時機：驗收完成')
  })
})
