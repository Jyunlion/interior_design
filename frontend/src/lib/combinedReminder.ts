import type { CaseClientTodo, MeetingNote } from '../api/types.ts'
import { meetingTodoMeeting, meetingWaitingDays } from './clientReminders.ts'
import { clientTodoActions } from './clientTodoActions.ts'
import { canRemindTodo, remindedRecently } from './clientTodoReminders.ts'
import { firstDecideDay } from './selectionDecisions.ts'
import { formatDay } from './dateText.ts'
import type { MessageCase } from './myWords.ts'
import { toCaseClient } from './myWords.ts'

export function reminderList(waiting: CaseClientTodo[], today: string): CaseClientTodo[] {
  const named = waiting.filter((todo) => (todo.signFrom ?? '') <= today && !remindedRecently(todo, today))
  return named.some((todo) => canRemindTodo(todo, today)) ? named : []
}

function decideText(todo: CaseClientTodo, today: string): string {
  const day = firstDecideDay(todo.decisions)
  if (!day) {
    return ''
  }
  return day < today ? '，要先訂貨，麻煩先選' : `，要先訂貨，麻煩 ${formatDay(day)}前選好`
}

function reminderLine(todo: CaseClientTodo, today: string): string {
  const action = clientTodoActions[todo.kind]
  switch (todo.kind) {
    case 'needs':
    case 'outlets':
    case 'cabinets':
    case 'lights':
    case 'doors':
    case 'aircons':
      return action
    case 'selections':
      return `${action}：${todo.count ?? 0} 項待選${decideText(todo, today)}`
    case 'item_sizes':
      return `${action}：還有 ${todo.count ?? 0} 項`
    case 'meeting': {
      const { heldOn, title } = meetingTodoMeeting(todo.title)
      return `${action}：${formatDay(heldOn)} ${title}`
    }
    default:
      return `${action}：${todo.label ?? todo.title}`
  }
}

export function combinedReminderMessage(caseData: MessageCase, todos: CaseClientTodo[], link: string, today: string): string {
  return toCaseClient(caseData, [
    `「${caseData.name}」還有 ${todos.length} 件等您看過，麻煩有空時點連結一件一件確認：`,
    ...todos.map((todo, at) => `${at + 1}. ${reminderLine(todo, today)}`),
    '想調整或有疑問都歡迎跟我說，謝謝！',
    link,
  ].join('\n'), 'waiting')
}

export function meetingTodo(note: MeetingNote, today: string): CaseClientTodo {
  return {
    kind: 'meeting',
    title: `${note.heldOn} ${note.title}`,
    overdue: false,
    token: note.shareToken,
    targetId: note.id,
    since: note.sentAt ?? undefined,
    waitingDays: meetingWaitingDays(note, today) ?? 0,
    lastRemindedAt: note.lastRemindedAt,
    remindCount: note.remindCount,
  }
}
