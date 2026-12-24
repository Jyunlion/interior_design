import { describe, expect, it } from 'vitest'
import type { ChangeOrder } from '../api/types.ts'
import { changeOrderReminderDue, groupChangeOrders } from './changeOrderGroups.ts'

const today = '2026-12-24'
const order = (id: number, changes: Partial<ChangeOrder>) => ({ id, status: 'draft', createdAt: '2026-12-20T02:00:00Z', sentAt: null, decidedAt: null, replyBy: '', ...changes }) as ChangeOrder
const idsOf = (groups: Record<string, ChangeOrder[]>) => Object.fromEntries(Object.entries(groups).map(([name, orders]) => [name, orders.map(({ id }) => id)]))

describe('groupChangeOrders', () => {
  it('sorts by who has to act, a waiting crew first and then the longest wait', () => {
    const orders = [
      order(1, {}),
      order(2, { createdAt: '2026-12-10T02:00:00Z' }),
      order(3, { createdAt: '2026-12-23T02:00:00Z' }),
      order(4, { parked: true }),
      order(5, { status: 'sent', sentAt: '2026-12-23T02:00:00Z' }),
      order(6, { status: 'sent', sentAt: '2026-12-12T02:00:00Z' }),
      order(7, { status: 'approved', decidedAt: '2026-12-22T02:00:00Z' }),
      order(8, { status: 'approved', decidedAt: '2026-12-22T02:00:00Z' }),
      order(9, { status: 'rejected', decidedAt: '2026-12-22T02:00:00Z' }),
      order(10, { status: 'rejected', decidedAt: '2026-12-21T02:00:00Z' }),
    ]
    expect(idsOf(groupChangeOrders(orders, { crewChangeDrafts: [3], crewResultsToTell: [8, 10] }, today))).toEqual({
      yours: [10, 8, 3, 2, 1], client: [6, 5], signed: [7, 8], returned: [9], parked: [4],
    })
  })
})

describe('changeOrderReminderDue', () => {
  it.each([
    ['just sent', { sentAt: '2026-12-24T02:00:00Z' }, false],
    ['three days without an answer', { sentAt: '2026-12-21T02:00:00Z' }, true],
    ['past the reply date', { sentAt: '2026-12-23T02:00:00Z', replyBy: '2026-12-23' }, true],
    ['reminded yesterday', { sentAt: '2026-12-10T02:00:00Z', lastRemindedAt: '2026-12-23T02:00:00Z' }, false],
  ])('%s', (_name, changes, due) => {
    expect(changeOrderReminderDue(order(1, { status: 'sent', ...changes }), today)).toBe(due)
  })
})
