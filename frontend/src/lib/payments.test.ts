import { describe, expect, it } from 'vitest'
import type { PaymentMilestone } from '../api/types.ts'
import { paymentMessage } from './payments.ts'

const milestone: PaymentMilestone = {
  id: 1,
  caseId: 1,
  position: 2,
  name: '第 2 期',
  amount: 400000,
  requestedAt: '2026-12-01T02:00:00Z',
  paidAt: null,
  paidAmount: 0,
  receiptNo: '',
  status: 'requested',
  shareToken: 'abc',
  adjustments: [],
}

describe('paymentMessage', () => {
  it('writes a plain request notice', () => {
    expect(paymentMessage({ name: '王宅', clientName: '王先生' }, milestone)).toBe(
      '王先生您好，「王宅」第 2 期款 NT$ 400,000 請款通知，明細請看連結：',
    )
  })

  it('writes a polite follow-up with the request date once overdue', () => {
    expect(paymentMessage({ name: '王宅', clientName: '' }, { ...milestone, status: 'overdue' })).toBe(
      '您好，「王宅」第 2 期款 NT$ 400,000 已於 2026/12/1 請款，目前還沒收到款項，想跟您確認一下，方便的話再麻煩安排，明細請看連結：',
    )
  })
})
