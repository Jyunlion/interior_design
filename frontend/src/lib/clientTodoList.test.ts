import { describe, expect, it } from 'vitest'
import type { ClientTodo, ShareAppointment } from '../api/types.ts'
import { clientTodoDueText, clientTodoEntries, foldedEntryKeys } from './clientTodoList.ts'

const today = '2026-12-22'
const change = { stepId: 1, name: '施工圖', from: '2026-12-20', dueOn: '2026-12-28' }

function todo(patch: Partial<ClientTodo>): ClientTodo {
  return { kind: 'drawing', title: '平面圖', overdue: false, ...patch }
}

function visit(patch: Partial<ShareAppointment>): ShareAppointment {
  return { id: 1, startsOn: '2026-12-24', startsAt: '', title: '丈量', place: '', note: '', agreed: false, reply: null, ...patch }
}

describe('clientTodoEntries', () => {
  it('puts what is past or due within a week first, then undated answers, then later dates and the optional feedback', () => {
    const todos = [
      todo({ kind: 'feedback', title: '回饋' }),
      todo({ kind: 'drawing', token: 'd' }),
      todo({ kind: 'payment', token: 'later', dueOn: '2027-01-20' }),
      todo({ kind: 'payment', token: 'soon', dueOn: '2026-12-29' }),
      todo({ kind: 'quote', token: 'q', dueOn: '2026-12-16', overdue: true }),
      todo({ kind: 'selections', token: 's', decisions: [{ location: '', item: '磁磚', by: '2026-12-23' }, { location: '', item: '地板', by: '' }] }),
    ]
    expect(clientTodoEntries(todos, [visit({})], [change], today).map((entry) => entry.key)).toEqual([
      'quote-q',
      'selections-s',
      'appointment-1',
      'payment-soon',
      'design-dates',
      'drawing-d',
      'payment-later',
      'feedback-0',
    ])
  })

  it('asks only about visits that are coming and still unanswered', () => {
    const reply = { status: 'ok' as const, by: '王太太', at: '', startsOn: '', startsAt: '', message: '' }
    const visits = [visit({ id: 1, startsOn: '2026-12-21' }), visit({ id: 2, reply }), visit({ id: 3, agreed: true }), visit({ id: 4 })]
    expect(clientTodoEntries([], visits, [], today).map((entry) => entry.key)).toEqual(['appointment-4'])
  })
})

describe('foldedEntryKeys', () => {
  const dated = (count: number) => Array.from({ length: count }, (_, index) => todo({ kind: 'payment', token: `p${index}`, dueOn: `2026-12-2${index}` }))

  it('shows up to five, and four plus a count beyond that', () => {
    expect(foldedEntryKeys(clientTodoEntries(dated(5), [], [], today)).size).toBe(0)
    expect([...foldedEntryKeys(clientTodoEntries(dated(7), [], [], today))]).toEqual(['payment-p4', 'payment-p5', 'payment-p6'])
  })

  it('never folds a selection whose decision day was changed, because opening the page counts as having seen it', () => {
    const changed = todo({ kind: 'selections', token: 's', decisions: [{ location: '', item: '磁磚', by: '2027-02-01', changedFrom: '2027-01-20' }] })
    expect([...foldedEntryKeys(clientTodoEntries([changed, ...dated(6)], [], [], today))]).toEqual(['payment-p4', 'payment-p5'])
  })
})

describe('clientTodoDueText', () => {
  it('says a date has passed without calling it overdue', () => {
    const passed = { dueOn: '2026-12-16', overdue: true }
    expect(clientTodoDueText(todo({ kind: 'payment', ...passed }))).toBe('付款期限 12/16（三），日期已過')
    expect(clientTodoDueText(todo({ kind: 'change_order', ...passed }))).toBe('回覆期限 12/16（三），日期已過')
    expect(clientTodoDueText(todo({ kind: 'client_item', ...passed }))).toBe('請於 12/16（三）前送到工地，日期已過')
    expect(clientTodoDueText(todo({ kind: 'task', ...passed }))).toBe('請於 12/16（三）前完成，日期已過')
  })

  it('tells the client what to do about an expired quote or agreement', () => {
    const expected = '有效期限 12/16（三）已過，要簽的話請先請設計師更新'
    expect(clientTodoDueText(todo({ kind: 'quote', dueOn: '2026-12-16', overdue: true }))).toBe(expected)
    expect(clientTodoDueText(todo({ kind: 'design_agreement', dueOn: '2026-12-16', overdue: true }))).toBe(expected)
  })
})
