import { describe, expect, it } from 'vitest'
import { openedLabel, receiptOpenedLabel, sendPhase } from './linkOpens.ts'

describe('openedLabel', () => {
  it('says when the client has not opened the link', () => {
    const link = { kind: 'quote' as const, targetId: 1, sentAt: '2026-12-10T06:05:00Z', openCount: 0 }
    expect(openedLabel(link)).toBe('已傳 12/10 14:05，業主還沒看')
    expect(openedLabel(link, '師傅')).toBe('已傳 12/10 14:05，師傅還沒看')
    expect(sendPhase(link)).toBe('sent')
  })

  it('says when nobody pressed send, and stays quiet until it knows', () => {
    const link = { kind: 'quote' as const, targetId: 1, sentAt: null, openCount: 0 }
    expect(openedLabel(link)).toBe('還沒傳給業主')
    expect(sendPhase(link)).toBe('unsent')
    expect(openedLabel(undefined)).toBe('')
    expect(sendPhase(undefined)).toBe('unknown')
  })

  it('does not claim a link from before sends were recorded was never sent', () => {
    const link = { kind: 'quote' as const, targetId: 1, sentAt: null, sendUnknown: true, openCount: 0 }
    expect(openedLabel(link)).toBe('業主還沒開啟連結')
    expect(sendPhase(link)).toBe('unknown')
  })

  it('shows the first open time in Taipei and how many times', () => {
    const open = { kind: 'quote' as const, targetId: 1, firstOpenedAt: '2026-12-10T06:05:00Z', lastOpenedAt: '2026-12-10T09:00:00Z', openCount: 3 }
    expect(openedLabel(open)).toBe('業主看過 12/10 14:05，共開了 3 次')
    expect(openedLabel({ ...open, openCount: 1 })).toBe('業主看過 12/10 14:05')
  })
})

describe('receiptOpenedLabel', () => {
  const open = { kind: 'payment' as const, targetId: 1, firstOpenedAt: '2026-11-20T03:00:00Z', lastOpenedAt: '2026-12-03T06:30:00Z', openCount: 4 }

  it('counts only opens after the payment was recorded', () => {
    expect(receiptOpenedLabel(open, { paidAt: '2026-12-01T00:00:00Z', paidRecordedAt: '2026-12-03T02:00:00Z' })).toBe('業主 12/3 14:30 已開啟收據')
    expect(receiptOpenedLabel(open, { paidAt: '2026-12-01T00:00:00Z', paidRecordedAt: '2026-12-03T06:30:00Z' })).toBe('業主還沒開啟收據')
    expect(receiptOpenedLabel(undefined, { paidAt: '2026-12-01T00:00:00Z', paidRecordedAt: '2026-12-03T02:00:00Z' })).toBe('業主還沒開啟收據')
  })

  it('falls back to the paid date for payments recorded before the time was kept', () => {
    expect(receiptOpenedLabel(open, { paidAt: '2026-12-01T00:00:00Z', paidRecordedAt: null })).toBe('業主 12/3 14:30 已開啟收據')
    expect(receiptOpenedLabel(open, { paidAt: '2026-12-04T00:00:00Z', paidRecordedAt: null })).toBe('業主還沒開啟收據')
  })
})
