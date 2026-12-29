import { describe, expect, it } from 'vitest'
import type { PaymentMilestone } from '../api/types.ts'
import { combinedBillingWaitText, earlierUnpaidText, earlyRequestText, metConditionText, triggerSettingLabel, unmetTriggerText } from './billingTrigger.ts'
import { installmentPath } from './casePlaces.ts'
import { billingReadyMilestones } from './installments.ts'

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

it('says the signed settlement made an installment billable, whatever its own condition was', () => {
  expect(triggerSettingLabel({ kind: 'trade_start', trade: '木作', metOn: '2026-12-29', ready: true, implied: true, settled: true })).toBe('請款時機：業主簽結算單，12/29 已達成')
})

describe('what an installment to act on says and where it is', () => {
  it('names the condition that was met, or the day the retention came due', () => {
    expect(metConditionText({ ...milestone, trigger: { kind: 'quote_confirmed', ready: true, metOn: '2026-12-02' } })).toBe('業主確認報價 12/2')
    expect(metConditionText({ ...milestone, retentionDue: true, retentionDueOn: '2026-12-01' })).toBe('保留款到期 12/1')
    expect(metConditionText(milestone)).toBe('')
  })

  it('links straight to the installment', () => {
    expect(installmentPath(4, 21)).toBe('/cases/4?tab=payments#payment-21')
  })
})

describe('earlyRequestText', () => {
  const retention = { ...milestone, retentionMonths: 12, retentionDueOn: '2027-12-01', retentionDue: false }

  it('names the date a held retention can be requested', () => {
    expect(earlyRequestText(retention, '2026-12-22')).toBe('保留款還沒到期：驗收後 12 個月，2027/12/1 起才可以請款。')
    expect(earlyRequestText({ ...retention, retentionDueOn: '' }, '2026-12-22')).toBe('保留款還沒到期：驗收後 12 個月才可以請款，這個案子還沒驗收。')
  })

  it('stays quiet once the retention is due, requested or not a retention', () => {
    expect(earlyRequestText({ ...retention, retentionDue: true }, '2027-12-01')).toBe('')
    expect(earlyRequestText({ ...retention, status: 'requested' }, '2026-12-22')).toBe('')
  })

  it('asks to check the work itself when no billing condition is set', () => {
    const text = '沒有設定請款時機，請先確認「木作完成」到了再請款。'
    expect(earlyRequestText(milestone, '2026-12-22')).toBe(text)
    expect(earlyRequestText({ ...milestone, trigger: { kind: '', ready: false } }, '2026-12-22')).toBe(text)
    expect(earlyRequestText({ ...milestone, kind: 'design', designAgreementId: 5 }, '2026-12-22')).toBe(text)
    expect(earlyRequestText({ ...milestone, kind: 'design' }, '2026-12-22')).toBe('')
    expect(earlyRequestText({ ...milestone, kind: 'advance' }, '2026-12-22')).toBe('')
    expect(earlyRequestText({ ...milestone, status: 'requested' }, '2026-12-22')).toBe('')
    expect(earlyRequestText({ ...milestone, trigger: { kind: 'accepted', metOn: '2026-12-10', ready: true } }, '2026-12-22')).toBe('')
  })
})

describe('billing trigger labels', () => {
  it('names the trade and the day it finished', () => {
    const ready = { ...milestone, trigger: { kind: 'trade_done' as const, trade: '木作', metOn: '2026-12-03', ready: true } }
    expect(metConditionText(ready)).toBe('木作完工 12/3')
    expect(triggerSettingLabel(ready.trigger)).toBe('請款時機：木作完工，12/3 已達成')
    expect(billingReadyMilestones([milestone, ready, { ...ready, status: 'requested' }])).toEqual([ready])
  })

  it('names the trade start day', () => {
    const ready = { ...milestone, name: '木作進場', trigger: { kind: 'trade_start' as const, trade: '木作', metOn: '2026-12-08', ready: true } }
    expect(metConditionText(ready)).toBe('木作進場 12/8')
    expect(triggerSettingLabel({ kind: 'trade_start', trade: '油漆', ready: false })).toBe('請款時機：油漆進場')
    expect(triggerSettingLabel({ kind: 'trade_start', trade: '油漆', ready: false, implied: true })).toBe('請款時機：油漆進場（照期名）')
  })

  it('names the quote confirmation for the first milestone', () => {
    const ready = { ...milestone, name: '簽約款', trigger: { kind: 'quote_confirmed' as const, metOn: '2026-12-04', ready: true } }
    expect(metConditionText(ready)).toBe('業主確認報價 12/4')
  })

  it('describes acceptance before it happens', () => {
    expect(triggerSettingLabel({ kind: 'accepted', ready: false })).toBe('請款時機：驗收完成')
    expect(triggerSettingLabel({ kind: 'trade_done', trade: '油漆', ready: false, reported: true })).toBe('請款時機：油漆完工，師傅已回報，你確認完工後就能請款')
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

describe('unmetTriggerText', () => {
  const today = '2026-12-22'
  const waitingFor = (trigger: PaymentMilestone['trigger']) => unmetTriggerText({ ...milestone, trigger }, today)

  it('says what the installment waits for and when that is scheduled', () => {
    expect(waitingFor({ kind: 'trade_done', trade: '油漆', ready: false, expectedOn: '2027-01-28' })).toBe('還沒到請款時機：油漆完工，排程到 1/28（四）。')
    expect(waitingFor({ kind: 'trade_done', trade: '油漆', ready: false, expectedOn: '2026-12-20' })).toBe('還沒到請款時機：油漆完工，排程到 12/20（日），還沒回報完工。')
    expect(waitingFor({ kind: 'trade_done', trade: '油漆', ready: false, reported: true, expectedOn: '2026-12-20' })).toBe('還沒到請款時機：油漆完工，師傅已回報，你確認完工後就能請款。')
    expect(waitingFor({ kind: 'trade_start', trade: '油漆', ready: false, expectedOn: '2027-01-20' })).toBe('還沒到請款時機：油漆進場，排在 1/20（三）。')
    expect(waitingFor({ kind: 'accepted', ready: false })).toBe('還沒到請款時機：驗收完成。')
  })

  it('stays quiet when the condition is met, not set, or the installment is already requested', () => {
    expect(waitingFor(undefined)).toBe('')
    expect(waitingFor({ kind: '', ready: false })).toBe('')
    expect(waitingFor({ kind: 'trade_done', trade: '油漆', metOn: '2026-12-20', ready: true })).toBe('')
    expect(unmetTriggerText({ status: 'requested', trigger: { kind: 'accepted', ready: false } }, today)).toBe('')
  })
})

describe('earlierUnpaidText', () => {
  const billed = (id: number, amount: number, extra: Partial<PaymentMilestone> = {}): PaymentMilestone => ({ ...milestone, id, name: `第 ${id} 期`, amount, requestedAt: '2026-12-10T00:00:00Z', status: 'requested', ...extra })

  it('names the earlier installment that is requested but not received', () => {
    expect(earlierUnpaidText([billed(1, 475833), { ...milestone, id: 2 }], 2)).toBe('前面的「第 1 期」還有 NT$ 475,833 沒收到')
    expect(earlierUnpaidText([billed(1, 475833, { name: '簽約', label: '工程款（簽約）' }), { ...milestone, id: 2 }], 2)).toBe('前面的「工程款（簽約）」還有 NT$ 475,833 沒收到')
    expect(earlierUnpaidText([billed(1, 475833), billed(2, 509333, { status: 'partial', paidAmount: 9333 }), { ...milestone, id: 3 }], 3)).toBe('前面 2 期還有 NT$ 975,833 沒收到')
  })

  it('leaves out paid, unrequested, later and fully reported installments', () => {
    const report = { id: 1, amount: 475833, reportedBy: '王', reportedAt: '2026-12-11T00:00:00Z', transferredOn: '2026-12-11', accountLast5: '', note: '' }
    expect(earlierUnpaidText([{ ...milestone, id: 1 }, billed(2, 100, { status: 'paid', paidAmount: 100 }), billed(3, 475833, { transferReports: [report] }), { ...milestone, id: 4 }, billed(5, 900)], 4)).toBe('')
  })
})
