import { describe, expect, it } from 'vitest'
import { openedLabel } from './linkOpens.ts'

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
