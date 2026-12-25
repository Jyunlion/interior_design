import { describe, expect, it } from 'vitest'
import type { PunchItem, PunchRoom } from '../api/types.ts'
import { openGroups, punchStateOf } from './punchBoard.ts'
import { foundThisRound, nextRoom, notLookedAt, recheckResult, recheckResultText, sentBack, toRecheck, walkRooms } from './punchWalk.ts'
import { newQuickDraft, type QuickDraft } from './quickDrafts.ts'

const now = Date.parse('2026-12-24T06:00:00Z')
const item = (id: number, patch: Partial<PunchItem> = {}): PunchItem => ({ id, caseId: 7, location: '客廳', description: '刮傷', trade: '木作', status: 'open', createdAt: '2026-12-24T05:00:00Z', fixedAt: null, photoIds: [], ...patch })
const room = (name: string, itemIds: number[] = [], clearedAt: string | null = null, kind: PunchRoom['kind'] = 'room'): PunchRoom => ({ name, kind, itemIds, clearedAt })
const draft = (kind: QuickDraft['kind'], value: QuickDraft['value']): QuickDraft => ({ ...newQuickDraft(kind, { id: 7, name: '王宅' }, '2026-12-24'), value })
const report = { by: '阿明', note: '', at: '2026-12-23T05:00:00Z', photoIds: [] }

describe('a walk through the rooms', () => {
  const rooms = [room('客廳', [1]), room('主臥', [2]), room('廚房', [], '2026-12-24T04:00:00Z'), room('客浴', [], '2026-12-20T04:00:00Z'), room('全室', [], null, 'whole')]
  const items = [item(1), item(2, { createdAt: '2026-12-10T05:00:00Z' })]

  it('counts a room as looked at when something was found or it was cleared on this walk', () => {
    const seen = walkRooms({ rooms, items, drafts: [], now })
    expect(seen.map(({ name, found, clear }) => [name, found, clear])).toEqual([
      ['客廳', 1, false],
      ['主臥', 0, false],
      ['廚房', 0, true],
      ['客浴', 0, false],
    ])
    expect(notLookedAt(seen)).toEqual(['主臥', '客浴'])
    expect(nextRoom(seen, '客廳')).toBe('主臥')
    expect(nextRoom(seen, '客浴')).toBe('主臥')
  })

  it('also counts what still waits on the phone', () => {
    const drafts = [draft('punch', { location: '主臥' }), draft('room', { room: '客浴', clear: true }), draft('room', { room: '廚房', clear: false })]
    const seen = walkRooms({ rooms, items, drafts, now })
    expect(notLookedAt(seen)).toEqual(['廚房'])
    expect(nextRoom(seen, '廚房')).toBeNull()
  })

  it('offers common rooms when the case has few, without warning about them', () => {
    const seen = walkRooms({ rooms: [room('主臥')], items: [], drafts: [], extra: '儲藏室', now })
    expect(seen[0].name).toBe('主臥')
    expect(seen.map(({ name }) => name)).toEqual(expect.arrayContaining(['客廳', '浴室', '儲藏室']))
    expect(notLookedAt(seen)).toEqual(['主臥'])
  })

  it('rechecks only what a crew reported, room by room, and lists what was sent back', () => {
    const reported = [item(1, { fixReport: report }), item(2, { fixReport: report }), item(3, { fixReport: report, status: 'fixed' }), item(4), item(5, { fixReport: report })]
    const places = [room('主臥', [2]), room('客廳', [1, 3, 4, 5])]
    expect(toRecheck(reported, places, [draft('recheck', { itemId: 5, what: '客廳 刮傷' })]).map(({ id }) => id)).toEqual([2, 1])
    const back = { note: '只改一半', at: '2026-12-24T05:30:00Z' }
    expect(sentBack([item(1, { recheck: back }), item(2, { recheck: back, fixReport: report }), item(3, { recheck: { note: '', at: '2026-12-20T05:30:00Z' } })], now).map(({ id }) => id)).toEqual([1])
  })
})

describe('the result of a recheck', () => {
  it('counts what passed and what did not on this round, with answers still on the phone', () => {
    const items = [
      item(1, { status: 'fixed', fixedAt: '2026-12-24T05:30:00Z', fixReport: report }),
      item(2, { status: 'fixed', fixedAt: '2026-12-20T05:30:00Z', fixReport: report }),
      item(3, { status: 'fixed', fixedAt: '2026-12-24T05:30:00Z' }),
      item(4, { recheck: { note: '', at: '2026-12-24T05:40:00Z' } }),
      item(5, { fixReport: report }),
      item(6, { fixReport: report }),
    ]
    const drafts = [draft('recheck', { itemId: 5, passed: true }), draft('recheck', { itemId: 6, passed: false }), draft('recheck', { itemId: 1, passed: true })]
    const result = recheckResult(items, drafts, now)
    expect(result).toEqual({ passed: 2, failed: 2 })
    expect(recheckResultText(result)).toBe('通過 2 項，還要改 2 項')
    expect(recheckResultText({ passed: 3, failed: 0 })).toBe('通過 3 項')
    expect(recheckResultText({ passed: 0, failed: 0 })).toBe('')
  })
})

describe('what belongs to this walk', () => {
  it('leaves out what was written down before a long pause', () => {
    const items = [item(1, { createdAt: '2026-12-24T01:00:00Z' }), item(2, { createdAt: '2026-12-24T04:30:00Z' }), item(3, { createdAt: '2026-12-24T05:50:00Z' })]
    expect(foundThisRound(items, [], now).map(({ id }) => id)).toEqual([2, 3])
    expect(foundThisRound([items[0]], [], now)).toEqual([])
    expect(foundThisRound(items, [room('廚房', [], '2026-12-24T02:00:00Z')], now).map(({ id }) => id)).toEqual([1, 2, 3])
  })
})

describe('the list of defects', () => {
  it('puts what a crew reported first, by room or by trade', () => {
    const items = [item(1), item(2, { trade: '油漆' }), item(3, { location: '主臥', trade: '油漆', fixReport: report }), item(4, { status: 'fixed' })]
    const places = [room('客廳', [1, 2, 4]), room('主臥', [3])]
    expect(openGroups(items, places, 'room').map(({ name, items: own }) => [name, own.map(({ id }) => id)])).toEqual([
      ['主臥', [3]],
      ['客廳', [1, 2]],
    ])
    expect(openGroups(items, places, 'trade').map(({ name, items: own }) => [name, own.map(({ id }) => id)])).toEqual([
      ['油漆', [3, 2]],
      ['木作', [1]],
    ])
    expect(items.map(punchStateOf)).toEqual(['open', 'open', 'reported', 'passed'])
  })
})
