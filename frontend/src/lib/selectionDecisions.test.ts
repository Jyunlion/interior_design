import { describe, expect, it } from 'vitest'
import type { CaseClientTodo } from '../api/types.ts'
import { alertTiming } from './caseAlerts.ts'
import { clientTodoAlerts } from './caseAlertSources.ts'
import { canRemindTodo, remindersDue } from './clientTodoReminders.ts'

const todo: CaseClientTodo = {
  kind: 'selections',
  title: '選材確認',
  count: 2,
  overdue: false,
  token: 's',
  targetId: 7,
  since: '2027-01-06T02:00:00Z',
  waitingDays: 1,
  decisions: [{ location: '客浴', item: '地磚', by: '2027-01-10' }],
}

describe('a selection with a day to decide', () => {
  it('can be reminded three days before that day, not only after three days of waiting', () => {
    expect(canRemindTodo(todo, '2027-01-06')).toBe(false)
    expect(canRemindTodo(todo, '2027-01-07')).toBe(true)
    expect(canRemindTodo(todo, '2027-01-20')).toBe(true)
    expect(canRemindTodo({ ...todo, since: undefined }, '2027-01-07')).toBe(false)
    expect(canRemindTodo({ ...todo, decisions: [{ location: '', item: '地磚', by: '', changedFrom: '2027-01-06' }] }, '2027-01-07')).toBe(false)
    expect(remindersDue([{ ...todo, lastRemindedAt: '2027-01-07T02:00:00Z' }], '2027-01-09')).toEqual([])
  })

  it('counts the dated ones in the case alert', () => {
    const [alert] = clientTodoAlerts([{ ...todo, decisions: [...(todo.decisions ?? []), { location: '', item: '門檻', by: '2027-01-12' }] }])
    expect(alert.note).toBe('2 項待選，客浴・地磚等 2 項要先決定')
    expect(clientTodoAlerts([{ ...todo, decisions: undefined }])[0]).toMatchObject({ note: '2 項待選', dueOn: undefined })
  })

  it('dates the case alert by the first day', () => {
    const [alert] = clientTodoAlerts([todo])
    expect(alert).toMatchObject({ key: 'client-selections-7', dueOn: '2027-01-10', note: '2 項待選，客浴・地磚要先決定' })
    expect(alertTiming(alert, '2027-01-07')).toBe('1/10（日）前')
  })
})
