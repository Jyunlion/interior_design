import { afterEach, describe, expect, it } from 'vitest'
import type { PunchItem } from '../api/types.ts'
import { recheckMessage, type TradeGroup } from './punch.ts'
import { alreadySent, rememberPunchSent, sentPunch } from './punchSends.ts'

const item = (id: number, patch: Partial<PunchItem> = {}): PunchItem => ({ id, caseId: 7, location: '客廳', description: '漏漆', trade: '油漆', status: 'open', createdAt: '', fixedAt: null, photoIds: [], ...patch })
const group = (...items: PunchItem[]): TradeGroup => ({ trade: '油漆', tradeKey: '油漆', items })

describe('which crews already have their list', () => {
  afterEach(() => localStorage.clear())

  it('asks again only when the list has something new for the crew', () => {
    rememberPunchSent(7, group(item(1), item(2)), new Date('2026-12-24T05:00:00Z'))
    const sent = sentPunch(7)
    expect(alreadySent(sent, group(item(1)))).toBe(true)
    expect(alreadySent(sent, group(item(1), item(3)))).toBe(false)
    expect(alreadySent(sent, group(item(1, { recheck: { note: '', at: '2026-12-24T06:00:00Z' } })))).toBe(false)
    expect(alreadySent(sentPunch(8), group(item(1)))).toBe(false)
  })

  it('tells the crew what the recheck still found', () => {
    const text = recheckMessage('王宅', '', group(item(1, { recheck: { note: '只改一半', at: '' } })), '阿明')
    expect(text).toContain('阿明師傅您好，「王宅」複驗後還有 1 項油漆要再麻煩您：')
    expect(text).toContain('1. 客廳：漏漆（複驗：只改一半）')
  })
})
