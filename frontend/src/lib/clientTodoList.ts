import type { ClientTodo, DesignDateChange, ShareAppointment } from '../api/types.ts'
import { upcomingAppointments } from './appointments.ts'
import { addDays, formatDay } from './schedule.ts'

export type ClientTodoEntry = { key: string; date: string; alwaysShown?: boolean } & (
  | { type: 'todo'; todo: ClientTodo }
  | { type: 'appointment'; appointment: ShareAppointment }
  | { type: 'design_dates'; changes: DesignDateChange[] }
)

export const clientTodosTitleId = 'client-todos-title'

const urgentDays = 7
const shownWhenFolded = 4
const passedText = '，日期已過'
const expiringKinds = new Set<ClientTodo['kind']>(['quote', 'design_agreement'])

export function awaitsReply({ reply, agreed }: Pick<ShareAppointment, 'reply' | 'agreed'>): boolean {
  return !reply && !agreed
}

export function isExpired(todo: Pick<ClientTodo, 'kind' | 'overdue'>): boolean {
  return todo.overdue && expiringKinds.has(todo.kind)
}

function earliestDecision(todo: ClientTodo): string {
  return (todo.decisions ?? []).map((decision) => decision.by).filter(Boolean).sort()[0] ?? ''
}

function todoEntry(todo: ClientTodo, index: number): ClientTodoEntry {
  return {
    type: 'todo',
    key: `${todo.kind}-${todo.token ?? todo.id ?? index}`,
    date: todo.dueOn || earliestDecision(todo),
    alwaysShown: todo.decisions?.some((decision) => decision.changedFrom),
    todo,
  }
}

function appointmentEntry(appointment: ShareAppointment): ClientTodoEntry {
  return { type: 'appointment', key: `appointment-${appointment.id}`, date: appointment.startsOn, appointment }
}

function urgency(entry: ClientTodoEntry, today: string): number {
  if (entry.type === 'todo' && entry.todo.kind === 'feedback') {
    return 3
  }
  if (!entry.date) {
    return 1
  }
  return entry.date <= addDays(today, urgentDays) ? 0 : 2
}

export function clientTodoEntries(todos: ClientTodo[], appointments: ShareAppointment[], changes: DesignDateChange[], today: string): ClientTodoEntry[] {
  const dates: ClientTodoEntry[] = changes.length > 0 ? [{ type: 'design_dates', key: 'design-dates', date: '', changes }] : []
  return [...dates, ...todos.map(todoEntry), ...upcomingAppointments(appointments, today).filter(awaitsReply).map(appointmentEntry)].sort(
    (a, b) => urgency(a, today) - urgency(b, today) || a.date.localeCompare(b.date),
  )
}

export function foldedEntryKeys(entries: ClientTodoEntry[]): Set<string> {
  if (entries.length <= shownWhenFolded + 1) {
    return new Set()
  }
  return new Set(entries.slice(shownWhenFolded).filter((entry) => !entry.alwaysShown).map((entry) => entry.key))
}

export function clientTodoDueText(todo: ClientTodo): string {
  if (!todo.dueOn) {
    return ''
  }
  const day = formatDay(todo.dueOn)
  if (isExpired(todo)) {
    return `有效期限 ${day}已過，要簽的話請先請設計師更新`
  }
  const passed = todo.overdue ? passedText : ''
  const changed = todo.dueChangedFrom ? `，原訂 ${formatDay(todo.dueChangedFrom)}` : ''
  switch (todo.kind) {
    case 'quote':
      return `報價有效至 ${day}`
    case 'design_agreement':
      return `委託單有效至 ${day}`
    case 'client_item':
      return `請於 ${day}前送到工地${passed}`
    case 'task':
      return `請於 ${day}前完成${passed}`
    case 'change_order':
      return `回覆期限 ${day}${passed}`
    default:
      return `付款期限 ${day}${passed}${changed}`
  }
}
