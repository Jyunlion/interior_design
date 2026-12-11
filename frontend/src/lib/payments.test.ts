import { describe, expect, it } from 'vitest'
import type { PaymentMilestone } from '../api/types.ts'
import { paymentDueText, paymentLabel, paymentMessage, receiptMessage } from './payments.ts'

const milestone: PaymentMilestone = {
  id: 1,
  caseId: 1,
  position: 2,
  name: '第 2 期',
  amount: 400000,
  requestedAt: '2026-12-01T02:00:00Z',
  paidAt: null,
  paidRecordedAt: null,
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

  it('asks the client to pay by the due date', () => {
    expect(paymentMessage({ name: '王宅', clientName: '王先生' }, { ...milestone, dueOn: '2026-12-08' })).toBe(
      '王先生您好，「王宅」第 2 期款 NT$ 400,000 請款通知，請於 12/8（二）前付款，明細請看連結：',
    )
  })

  it('does not repeat the client name when the case name already has it', () => {
    expect(paymentMessage({ name: '林太太 中和浴室翻新', clientName: '林太太' }, milestone)).toMatch(/^您好，「林太太 中和浴室翻新」/)
  })

  it('mentions the passed due date in an overdue follow-up', () => {
    expect(paymentMessage({ name: '王宅', clientName: '' }, { ...milestone, status: 'overdue', dueOn: '2026-12-08' })).toBe(
      '您好，「王宅」第 2 期款 NT$ 400,000 已於 2026/12/1 請款（付款期限 12/8（二）），目前還沒收到款項，想跟您確認一下，方便的話再麻煩安排，明細請看連結：',
    )
  })

  it('writes a polite follow-up with the request date once overdue', () => {
    expect(paymentMessage({ name: '王宅', clientName: '' }, { ...milestone, status: 'overdue' })).toBe(
      '您好，「王宅」第 2 期款 NT$ 400,000 已於 2026/12/1 請款，目前還沒收到款項，想跟您確認一下，方便的話再麻煩安排，明細請看連結：',
    )
  })
})

describe('receiptMessage', () => {
  const paid: PaymentMilestone = { ...milestone, status: 'paid', paidAt: '2026-12-05T00:00:00Z', paidAmount: 398000 }

  it('thanks the client with the amount received, date and receipt number', () => {
    expect(receiptMessage({ name: '王宅', clientName: '王先生' }, { ...paid, receiptNo: 'AB-12345678' })).toBe(
      '王先生您好，「王宅」第 2 期款 NT$ 398,000 已於 2026/12/5 收到，謝謝您！收款收據（發票／收據號碼 AB-12345678）請看連結：',
    )
  })

  it('leaves out the receipt number when there is none', () => {
    expect(receiptMessage({ name: '王宅', clientName: '' }, paid)).toBe('您好，「王宅」第 2 期款 NT$ 398,000 已於 2026/12/5 收到，謝謝您！收款收據請看連結：')
  })
})

describe('paymentDueText', () => {
  it('asks to pay by the due date while requested', () => {
    expect(paymentDueText({ status: 'requested', dueOn: '2026-12-18' })).toBe('請於 12/18（五）前付款')
  })

  it('stays polite once overdue', () => {
    expect(paymentDueText({ status: 'overdue', dueOn: '2026-12-18' })).toBe('付款期限為 12/18（五），若已匯款請告知設計師，謝謝您')
  })

  it('says nothing once paid or without a due date', () => {
    expect(paymentDueText({ status: 'paid', dueOn: '2026-12-18' })).toBe('')
    expect(paymentDueText({ status: 'requested' })).toBe('')
  })
})

describe('paymentLabel', () => {
  it('adds 款 only when the milestone name does not already end with it', () => {
    expect(paymentLabel('第 2 期')).toBe('第 2 期款')
    expect(paymentLabel('開工款')).toBe('開工款')
  })
})
