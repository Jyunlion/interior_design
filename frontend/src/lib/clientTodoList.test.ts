import { describe, expect, it } from 'vitest'
import type { ClientTodo, ShareAppointment, ShareTodosLeft } from '../api/types.ts'
import { clientTodoDueText, clientTodoEntries, foldedEntryKeys, stepsLeft, todosHeading, waitingForDesigner } from './clientTodoList.ts'
import { foldedText } from './foldedTodos.ts'

const today = '2026-12-22'
const change = { stepId: 1, name: '施工圖', from: '2026-12-20', dueOn: '2026-12-28' }

function todo(patch: Partial<ClientTodo>): ClientTodo {
  return { kind: 'drawing', title: '平面圖', overdue: false, ...patch }
}

function visit(patch: Partial<ShareAppointment>): ShareAppointment {
  return { id: 1, startsOn: '2026-12-24', startsAt: '', title: '丈量', place: '', note: '', agreed: false, reply: null, ...patch }
}

const nextStep = (todosLeft: ShareTodosLeft, currentToken: string, day: string) => stepsLeft(todosLeft, currentToken, day)[0] ?? null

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
      'selections-s',
      'appointment-1',
      'payment-soon',
      'design-dates',
      'drawing-d',
      'payment-later',
      'feedback-0',
    ])
  })

  it('starts with the visit someone has to be there for today, then what is due today, before choices with older dates', () => {
    const tiles = todo({ kind: 'selections', token: 's', decisions: [{ location: '主浴', item: '壁磚', by: '2026-12-10' }] })
    const paidLate = todo({ kind: 'payment', token: 'late', dueOn: '2026-12-15', overdue: true })
    const dueToday = todo({ kind: 'task', id: 9, dueOn: today })
    const decideToday = todo({ kind: 'selections', token: 't', decisions: [{ location: '', item: '門把', by: '2026-12-01' }, { location: '', item: '地板', by: today }] })
    const entries = clientTodoEntries([tiles, paidLate, dueToday, decideToday], [visit({ id: 1, startsOn: '2026-12-23' }), visit({ id: 2, startsOn: today })], [], today)
    expect(entries.map((entry) => entry.key)).toEqual(['appointment-2', 'task-9', 'selections-t', 'selections-s', 'payment-late', 'appointment-1'])
  })

  it('asks only about visits that are coming and still unanswered', () => {
    const reply = { status: 'ok' as const, by: '王太太', at: '', startsOn: '', startsAt: '', message: '' }
    const visits = [visit({ id: 1, startsOn: '2026-12-21' }), visit({ id: 2, reply }), visit({ id: 3, agreed: true }), visit({ id: 4 })]
    expect(clientTodoEntries([], visits, [], today).map((entry) => entry.key)).toEqual(['appointment-4'])
  })
})

describe('waitingForDesigner', () => {
  it('keeps what only the designer can move out of the client list', () => {
    const expired = todo({ kind: 'quote', token: 'q', dueOn: '2026-12-16', overdue: true })
    const agreement = todo({ kind: 'design_agreement', token: 'a', dueOn: '2026-12-16', overdue: true })
    const reported = todo({ kind: 'payment', token: 'p', amount: 300, transferReported: true, reportedAmount: 300 })
    const partly = todo({ kind: 'payment', token: 'p2', amount: 300, transferReported: true, reportedAmount: 100 })
    const late = todo({ kind: 'payment', token: 'p3', dueOn: '2026-12-16', overdue: true })
    const todos = [expired, agreement, reported, partly, late]
    expect(waitingForDesigner(todos)).toEqual([expired, agreement, reported])
    expect(clientTodoEntries(todos, [], [], today).map((entry) => entry.key)).toEqual(['payment-p3', 'payment-p2'])
  })
})

describe('todosHeading', () => {
  const heading = (todos: ClientTodo[]) => {
    const entries = clientTodoEntries(todos, [], [], today)
    return todosHeading(entries, foldedEntryKeys(entries), today)
  }

  it('says the rest can wait only when none of it is due within a week', () => {
    const undated = Array.from({ length: 6 }, (_, index) => todo({ token: `d${index}` }))
    expect(heading(undated)).toBe('先處理這 2 件，其他不急')
    expect(heading(undated.map((entry) => ({ ...entry, kind: 'payment', dueOn: '2026-12-24' })))).toBe('先處理這 2 件')
    expect(heading(undated.slice(0, 3))).toBe('待您處理')
  })
})

describe('nextStep', () => {
  const left = (...todos: ClientTodo[]) => ({ todos, appointments: [], designDateChanges: [] })

  it('names the most urgent thing left, without the page she is on or what waits for the designer', () => {
    const expired = todo({ kind: 'quote', token: 'q', dueOn: '2026-12-16', overdue: true })
    const selections = todo({ kind: 'selections', token: 's', count: 2, decisions: [{ location: '', item: '磁磚', by: '2026-12-23' }] })
    const needs = todo({ kind: 'needs', title: '需求清單', token: 'n' })
    expect(nextStep(left(expired, needs, selections), 's', today)).toEqual({ title: '確認需求清單', detail: '需求清單', token: 'n', key: 'n' })
    expect(nextStep(left(expired, needs, selections), 'n', today)).toEqual({ title: '確認選材', detail: '2 項待選，最好在 12/23（三）前決定', token: 's', key: 's' })
    expect(nextStep(left(expired, needs), 'n', today)).toBeNull()
    expect(nextStep(left(expired, { ...needs, asked: true }, selections), 'x', today)?.key).toBe('s')
  })

  it('names each step the same way however the rest of the list changes', () => {
    const sizes = todo({ kind: 'item_sizes', title: '家電尺寸', count: 3, dueOn: '2026-12-20' })
    const needs = todo({ kind: 'needs', title: '需求清單', token: 'n' })
    const keys = (...todos: ClientTodo[]) => stepsLeft(left(...todos), 'x', today).map(({ key }) => key)
    expect(keys(needs, sizes)).toEqual(['item_sizes-家電尺寸', 'n'])
    expect(keys(sizes)).toEqual(['item_sizes-家電尺寸'])
  })

  it('sends her to the progress page for what is answered there, and skips what has no link yet', () => {
    expect(nextStep(left(todo({ kind: 'meeting', title: '討論' }), todo({ kind: 'task', id: 3, title: '選門把', dueOn: '2027-02-01' })), 'x', today)).toEqual({ title: '設計師請您', detail: '選門把，請於 2/1（一）前完成', key: 'task-3' })
    expect(nextStep({ todos: [], appointments: [visit({})], designDateChanges: [change] }, 'x', today)).toEqual({ title: '請您到場', detail: '丈量，12/24（四）', key: 'appointment-' + visit({}).id })
    expect(nextStep({ todos: [], designDateChanges: [change] }, 'x', today)).toEqual({ title: '看改過的日期', detail: '施工圖', key: 'design-dates' })
  })
})

describe('foldedEntryKeys', () => {
  const dated = (count: number) => Array.from({ length: count }, (_, index) => todo({ kind: 'payment', token: `p${index}`, dueOn: `2026-12-2${index}` }))

  it('shows up to three, and two plus a count beyond that', () => {
    expect(foldedEntryKeys(clientTodoEntries(dated(3), [], [], today)).size).toBe(0)
    expect([...foldedEntryKeys(clientTodoEntries(dated(5), [], [], today))]).toEqual(['payment-p1', 'payment-p3', 'payment-p4'])
  })

  it('never folds a selection whose decision day was changed, because opening the page counts as having seen it', () => {
    const changed = todo({ kind: 'selections', token: 's', decisions: [{ location: '', item: '磁磚', by: '2027-02-01', changedFrom: '2027-01-20' }] })
    expect([...foldedEntryKeys(clientTodoEntries([changed, ...dated(4)], [], [], today))]).toEqual(['payment-p1', 'payment-p3'])
  })

  it('says how many of the folded ones have a date, and which comes first', () => {
    const text = (todos: ClientTodo[]) => {
      const entries = clientTodoEntries(todos, [], [], today)
      return foldedText(entries, foldedEntryKeys(entries), today)
    }
    const undated = Array.from({ length: 3 }, (_, index) => todo({ token: `d${index}` }))
    expect(text([...undated, todo({ token: 'x' })])).toBe('還有 2 件')
    expect(text([...undated, ...dated(4)])).toBe('還有 5 件，2 件有期限：1 件日期已過，最近 12/23（三）')
    expect(text(['a', 'b', 'c', 'd'].map((token) => todo({ kind: 'payment', token, dueOn: '2026-12-20' })))).toBe('還有 2 件，2 件有期限：2 件日期已過')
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
