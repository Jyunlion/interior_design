import { describe, expect, it } from 'vitest'
import type { PaymentMilestone } from '../api/types.ts'
import { owedNow, stageToOpen, tapeStages } from './paymentStory.ts'

const stage = (id: number, amount: number, extra: Partial<PaymentMilestone> = {}): PaymentMilestone => ({
  id, caseId: 1, position: id, name: `第 ${id} 期`, amount, requestedAt: null, paidAt: null, paidRecordedAt: null, paidAmount: 0, receiptNo: '', status: 'pending', shareToken: '', adjustments: [], ...extra,
})

const requestedAt = '2026-12-01T00:00:00Z'
const paid = stage(1, 30000, { status: 'paid', requestedAt, paidAt: requestedAt, paidAmount: 30000 })
const partly = stage(2, 40000, { status: 'partial', requestedAt, paidAmount: 10000, dueOn: '2026-12-05' })
const ready = stage(3, 20000)
const later = stage(4, 10000)

describe('the tape of a contract', () => {
  it('lays the stages end to end and tells what is billed, ready and later', () => {
    expect(tapeStages([paid, partly, ready, later], 100000, [ready])).toEqual([
      { id: 1, number: 1, from: 0, width: 30, paid: 100, state: 'billed' },
      { id: 2, number: 2, from: 30, width: 40, paid: 25, state: 'billed' },
      { id: 3, number: 3, from: 70, width: 20, paid: 0, state: 'ready' },
      { id: 4, number: 4, from: 90, width: 10, paid: 0, state: 'later' },
    ])
  })

  it('stays inside the tape when the stages add up to more than the contract, and is empty without money', () => {
    const last = tapeStages([stage(1, 60000), stage(2, 60000)], 100000, []).at(-1)!
    expect(last.from + last.width).toBeCloseTo(100)
    expect(tapeStages([stage(1, 0)], 0, [])).toEqual([])
  })

  it('fills a stage settled with a discount', () => {
    expect(tapeStages([{ ...paid, paidAmount: 25000 }], 30000, [])[0].paid).toBe(100)
  })
})

describe('what the client owes now', () => {
  it('counts only what is left of the requested stages and the longest delay', () => {
    const overdue = stage(5, 5000, { status: 'overdue', requestedAt, dueOn: '2026-12-02' })
    expect(owedNow([paid, partly, ready, overdue], '2026-12-08')).toEqual({ waiting: [partly, overdue], total: 35000, lateDays: 6 })
    expect(owedNow([paid, ready], '2026-12-08')).toEqual({ waiting: [], total: 0, lateDays: 0 })
  })
})

describe('the one stage that opens by itself', () => {
  const requested = stage(6, 5000, { status: 'requested', requestedAt })
  const reported = { ...requested, id: 7, transferReports: [{ id: 1, amount: 5000, transferredOn: '2026-12-08', accountLast5: '', note: '', reportedBy: '', reportedAt: requestedAt }] } as PaymentMilestone
  const stages = [paid, partly, ready, later, requested, reported]

  it.each([
    ['the one just requested', { justRequested: requested }, 6],
    ['a transfer to check', {}, 7],
    ['one partly paid', { stages: [paid, partly, ready] }, 2],
    ['one ready to bill', { stages: [paid, requested, ready] }, 3],
    ['one waiting for the client', { stages: [paid, requested, later], ready: [] }, 6],
    ['the next one', { stages: [paid, later], ready: [] }, 4],
  ])('is %s', (_what, focus, id) => {
    expect(stageToOpen({ ready: [ready], next: later, stages, ...focus })?.id).toBe(id)
  })
})
