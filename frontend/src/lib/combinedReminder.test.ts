import { describe, expect, it } from 'vitest'
import type { CaseClientTodo } from '../api/types.ts'
import { combinedReminderMessage, reminderList } from './combinedReminder.ts'

const today = '2026-12-20'
const todo = (change: Partial<CaseClientTodo>): CaseClientTodo => ({ kind: 'needs', title: '', overdue: false, token: 't', targetId: 1, since: '2026-12-10T02:00:00Z', waitingDays: 10, ...change })

describe('combined reminder', () => {
  it('waits three days, then names everything that was not reminded lately', () => {
    const fresh = todo({ kind: 'outlets', waitingDays: 1 })
    expect(reminderList([fresh], today)).toEqual([])
    const old = todo({})
    expect(reminderList([old, fresh], today)).toEqual([old, fresh])
    const reminded = todo({ kind: 'cabinets', lastRemindedAt: '2026-12-19T02:00:00Z' })
    expect(reminderList([reminded, fresh], today)).toEqual([])
    expect(reminderList([old, reminded, todo({ kind: 'drawing', signFrom: '2026-12-25' })], today)).toEqual([old])
  })

  it('writes one link and the day the materials are needed', () => {
    const selections = todo({ kind: 'selections', count: 2, decisions: [{ location: '主浴', item: '壁磚', by: '2026-12-28' }] })
    const text = combinedReminderMessage({ name: '林宅', clientName: '林小姐' }, [todo({}), selections], 'https://a.test/s/p', today)
    expect(text).toContain('「林宅」還有 2 件等您看過')
    expect(text).toContain('2. 確認選材：2 項待選，要先訂貨，麻煩 12/28（一）前選好')
    expect(text.split('https://')).toHaveLength(2)
  })
})
