import { describe, expect, it } from 'vitest'
import type { PaymentMilestone, TransferReport } from '../api/types.ts'
import { feesComeLast, nextInstallment, whenBillableText } from './installmentFold.ts'

const base: PaymentMilestone = {
  id: 1, caseId: 4, position: 0, name: '開工款', amount: 30000, requestedAt: null, paidAt: null, paidRecordedAt: null,
  paidAmount: 0, receiptNo: '', status: 'pending', shareToken: '', adjustments: [],
}
const paid: PaymentMilestone = { ...base, status: 'paid', paidAmount: 30000 }
const today = '2026-12-24'

describe('nextInstallment', () => {
  it('is the first pending one, only while nothing is due or waiting for money', () => {
    const later = { ...base, id: 2 }
    expect(nextInstallment([paid, later, { ...base, id: 3 }], [])).toBe(later)
    expect(nextInstallment([paid, later], [later])).toBeUndefined()
    expect(nextInstallment([{ ...base, status: 'requested' }, later], [])).toBeUndefined()
    expect(nextInstallment([paid], [])).toBeUndefined()
  })
})

describe('feesComeLast', () => {
  it('moves the design fees below once all are settled or the construction payments need her first', () => {
    const waiting: PaymentMilestone = { ...base, status: 'requested' }
    const reported: PaymentMilestone = { ...waiting, transferReports: [{ id: 1 } as TransferReport] }
    expect(feesComeLast({ designFees: [paid], milestones: [base] })).toBe(true)
    expect(feesComeLast({ designFees: [paid, base], milestones: [base] })).toBe(false)
    expect(feesComeLast({ designFees: [base], milestones: [{ ...base, status: 'overdue' }] })).toBe(true)
    expect(feesComeLast({ designFees: [reported], milestones: [reported] })).toBe(false)
    expect(feesComeLast({ designFees: [base], milestones: [reported] })).toBe(true)
    expect(feesComeLast({ designFees: [paid], milestones: [] })).toBe(false)
  })
})

describe('whenBillableText', () => {
  const text = (part: Partial<PaymentMilestone>, estimatedOn?: string) => whenBillableText({ ...base, ...part }, estimatedOn, today)

  it('says what the installment waits for and roughly when that is', () => {
    const painting = { trigger: { kind: 'trade_done' as const, trade: '油漆', ready: false } }
    expect(text(painting)).toBe('油漆完工後可請')
    expect(text(painting, '2027-01-21')).toMatch(/^油漆完工後，大約\s1\s月下旬$/)
    expect(text({ trigger: { ...painting.trigger, reported: true } })).toBe('師傅回報油漆完工，等你確認')
  })

  it('names the day a retention can be billed and says when nothing is set', () => {
    expect(text({ retentionMonths: 12 })).toBe('保留款，驗收後 12 個月可請')
    expect(text({ retentionMonths: 12, retentionDueOn: '2027-12-01' })).toBe('保留款，2027/12/1 起可請')
    expect(text({})).toBe('還沒設定請款時機')
  })
})
