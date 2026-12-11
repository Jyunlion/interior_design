import { describe, expect, it } from 'vitest'
import { openedLabel, receiptOpenedLabel } from './linkOpens.ts'

describe('openedLabel', () => {
  it('says when the client has not opened the link', () => {
    expect(openedLabel(undefined)).toBe('業主還沒開啟連結')
  })

  it('shows the first open time in Taipei and how many times', () => {
    const open = { kind: 'quote' as const, targetId: 1, firstOpenedAt: '2026-12-10T06:05:00Z', lastOpenedAt: '2026-12-10T09:00:00Z', openCount: 3 }
    expect(openedLabel(open)).toBe('業主 12/10 14:05 已讀，共開了 3 次')
    expect(openedLabel({ ...open, openCount: 1 })).toBe('業主 12/10 14:05 已讀')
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
