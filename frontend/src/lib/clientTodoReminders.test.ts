import { describe, expect, it } from 'vitest'
import type { CaseClientTodo } from '../api/types.ts'
import { canExtendTodo, remindersDue, todoReminderMessage } from './clientTodoReminders.ts'

const today = '2026-12-15'

const meeting: CaseClientTodo = {
  kind: 'meeting', title: '2026-12-01 廚房討論', overdue: false, token: 'm', targetId: 41, since: '2026-12-10T02:00:00Z', waitingDays: 5,
}

describe('remindersDue', () => {
  it('keeps only documents that can be reminded and were not reminded in the last 3 Taipei days', () => {
    const todos: CaseClientTodo[] = [
      meeting,
      { ...meeting, targetId: 42, waitingDays: 2 },
      { ...meeting, targetId: 43, lastRemindedAt: '2026-12-13T02:00:00Z' },
      { ...meeting, targetId: 44, lastRemindedAt: '2026-12-12T02:00:00Z' },
      { kind: 'change_order', title: '#1 追加插座', amount: 3000, dueOn: '2026-12-10', overdue: true, token: 'c', targetId: 21, waitingDays: 9 },
      { kind: 'payment', title: '第 1 期', amount: 300000, dueOn: '2026-12-01', overdue: true, token: 'p', targetId: 31, waitingDays: 20 },
      { kind: 'quote', title: '報價單 第 1 版', dueOn: '2026-12-17', overdue: false, token: 'q', targetId: 11, waitingDays: 10 },
      { kind: 'quote', title: '報價單 第 2 版', dueOn: '2027-01-30', overdue: false, token: 'q2', targetId: 12, waitingDays: 1 },
    ]
    expect(remindersDue(todos, today).map((todo) => `${todo.kind}-${todo.targetId}`)).toEqual(['meeting-41', 'meeting-44', 'change_order-21', 'quote-11'])
  })
})

describe('drawing approval reminders', () => {
  const drawing: CaseClientTodo = { kind: 'drawing', title: '平面配置圖 第 3 版', overdue: false, token: 'd', targetId: 51, since: '2026-12-11T02:00:00Z', waitingDays: 4 }

  it('waits 3 days before reminding the client to sign a drawing', () => {
    expect(remindersDue([drawing, { ...drawing, targetId: 52, waitingDays: 2 }], today).map((todo) => todo.targetId)).toEqual([51])
  })

  it('names the drawing version and links to the signing page', () => {
    const message = todoReminderMessage({ name: '王宅', clientName: '陳小姐' }, drawing)
    expect(message).toContain('陳小姐您好，之前傳給您的「平面配置圖 第 3 版」')
    expect(message).toContain('/s/d')
  })
})

describe('design agreement reminders', () => {
  const agreement: CaseClientTodo = { kind: 'design_agreement', title: '設計委託單 第 1 版', amount: 99750, overdue: false, token: 'a', targetId: 61, since: '2026-12-11T02:00:00Z', waitingDays: 4 }

  it('waits 3 days, then asks for the signature with the total and link', () => {
    expect(remindersDue([agreement, { ...agreement, targetId: 62, waitingDays: 2 }], today).map((todo) => todo.targetId)).toEqual([61])
    const message = todoReminderMessage({ name: '王宅', clientName: '陳小姐' }, agreement)
    expect(message).toContain('設計費共 NT$ 99,750')
    expect(message).toContain('/s/a')
  })

  it('reminds near and after its valid-until date even before 3 days', () => {
    const near = { ...agreement, waitingDays: 0, dueOn: '2026-12-18' }
    expect(remindersDue([near, { ...near, dueOn: '2026-12-19' }], today)).toEqual([near])
    expect(todoReminderMessage({ name: '王宅', clientName: '陳小姐' }, near)).toMatch(/有效到 12\/18（五）），不知道您看過了嗎？.*\/s\/a$/s)
    const expired = { ...near, dueOn: '2026-12-14', overdue: true }
    expect(canExtendTodo(expired, today)).toBe(true)
    const message = todoReminderMessage({ name: '王宅', clientName: '陳小姐' }, expired)
    expect(message).toContain('有效到 12/14（一），已經過期了')
    expect(message).not.toContain('/s/a')
  })
})
