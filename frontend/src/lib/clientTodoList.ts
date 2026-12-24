import type { ClientTodo, DesignDateChange, ShareAppointment, ShareTodosLeft } from '../api/types.ts'
import { upcomingAppointments } from './appointments.ts'
import { quantityText } from './clientItems.ts'
import { type ListKind, listNames } from './clientList.ts'
import { clientTodoActions } from './clientTodoActions.ts'
import { todayInTaipei, unbrokenMoney } from './format.ts'
import { remainingAfterReports } from './payments.ts'
import { addDays, compareDue, formatDay } from './schedule.ts'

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

export function stillDue(todo: ClientTodo): number {
  return remainingAfterReports(todo.amount ?? 0, todo.reportedAmount, todo.transferReported)
}

function waitsForDesigner(todo: ClientTodo): boolean {
  return Boolean(todo.asked) || Boolean(todo.revising) || isExpired(todo) || (Boolean(todo.transferReported) && stillDue(todo) <= 0)
}

export function waitingForDesigner(todos: ClientTodo[]): ClientTodo[] {
  return todos.filter(waitsForDesigner)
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

const urgencies = ['on-site', 'soon', 'undated', 'later', 'optional'] as const

function urgencyOf(entry: ClientTodoEntry, today: string): (typeof urgencies)[number] {
  if (entry.type === 'todo' && entry.todo.kind === 'feedback') {
    return 'optional'
  }
  if (entry.type === 'appointment' && entry.date === today) {
    return 'on-site'
  }
  if (!entry.date) {
    return 'undated'
  }
  return entry.date <= addDays(today, urgentDays) ? 'soon' : 'later'
}

function dueDay(entry: ClientTodoEntry, today: string): string {
  const decidesToday = entry.type === 'todo' && entry.todo.decisions?.some(({ by }) => by === today)
  return decidesToday ? today : entry.date
}

function compareEntries(a: ClientTodoEntry, b: ClientTodoEntry, today: string): number {
  return urgencies.indexOf(urgencyOf(a, today)) - urgencies.indexOf(urgencyOf(b, today)) || compareDue(dueDay(a, today), dueDay(b, today), today)
}

export function inClientOrder<T extends ClientTodo>(todos: T[], today: string): T[] {
  const ordered = todos.map((todo, index) => ({ todo, entry: todoEntry(todo, index) }))
  return ordered.sort((a, b) => Number(waitsForDesigner(a.todo)) - Number(waitsForDesigner(b.todo)) || compareEntries(a.entry, b.entry, today)).map(({ todo }) => todo)
}

export function clientTodoEntries(todos: ClientTodo[], appointments: ShareAppointment[], changes: DesignDateChange[], today: string): ClientTodoEntry[] {
  const dates: ClientTodoEntry[] = changes.length > 0 ? [{ type: 'design_dates', key: 'design-dates', date: '', changes }] : []
  return [...dates, ...todos.filter((todo) => !waitsForDesigner(todo)).map(todoEntry), ...upcomingAppointments(appointments, today).filter(awaitsReply).map(appointmentEntry)].sort(
    (a, b) => compareEntries(a, b, today),
  )
}

export function foldedEntryKeys(entries: ClientTodoEntry[]): Set<string> {
  if (entries.length <= shownWhenFolded + 1) {
    return new Set()
  }
  return new Set(entries.slice(shownWhenFolded).filter((entry) => !entry.alwaysShown).map((entry) => entry.key))
}

export function todosHeading(entries: ClientTodoEntry[], folded: Set<string>, today: string): string {
  if (folded.size === 0) {
    return '待您處理'
  }
  const restCanWait = entries.every((entry) => !folded.has(entry.key) || !['on-site', 'soon'].includes(urgencyOf(entry, today)))
  return `先處理這 ${entries.length - folded.size} 件${restCanWait ? '，其他不急' : ''}`
}

export function clientTodoTitle(todo: Pick<ClientTodo, 'kind' | 'asked' | 'revising'>): string {
  if (todo.revising) {
    return '設計師正在改報價'
  }
  return todo.asked ? `已請設計師修改${todo.kind === 'proposal' ? '設計提案' : listNames[todo.kind as ListKind]}` : clientTodoActions[todo.kind]
}

export function clientTodoSubject(todo: ClientTodo): string {
  if (todo.revising) {
    return `${todo.title.replace('報價單 ', '')}先不用簽，改好會再請您確認`
  }
  switch (todo.kind) {
    case 'selections':
      return `${todo.count ?? 0} 項待選`
    case 'acceptance':
      return '缺失都已改善，請確認後簽名'
    case 'client_item':
      return `${todo.title}${quantityText(todo.count ?? 1)}`
    case 'feedback':
      return '有空時給我們評分與幾句話'
    case 'handover':
      return todo.count ? `還有 ${todo.count} 項等您確認收到` : '都確認收到了，請簽名'
    case 'item_sizes':
      return `還有 ${todo.count ?? 0} 項沒填好`
    default:
      return todo.label ?? todo.title
  }
}

export function clientTodoDeadline(todo: ClientTodo): string {
  const due = clientTodoDueText(todo)
  if (!todo.transferReported) {
    return due
  }
  const remaining = stillDue(todo)
  if (remaining <= 0) {
    return ''
  }
  return due ? `尚差 ${unbrokenMoney(remaining)}・${due}` : `尚差 ${unbrokenMoney(remaining)}`
}

export type NextStep = { key: string; title: string; detail: string; token?: string }

const answeredOnProgressPage = new Set<ClientTodo['kind']>(['task', 'client_item', 'item_sizes', 'feedback'])

function stepFor(entry: ClientTodoEntry): NextStep {
  if (entry.type === 'design_dates') {
    return { key: entry.key, title: '看改過的日期', detail: entry.changes.map((change) => change.name).join('、') }
  }
  if (entry.type === 'appointment') {
    return { key: entry.key, title: '請您到場', detail: `${entry.appointment.title}，${formatDay(entry.appointment.startsOn)}` }
  }
  const { todo } = entry
  const due = clientTodoDeadline(todo) || (entry.date && `最好在 ${formatDay(entry.date)}前決定`)
  const step = { key: todo.token ?? `${todo.kind}-${todo.id ?? todo.title}`, title: clientTodoActions[todo.kind], detail: [clientTodoSubject(todo), due].filter(Boolean).join('，') }
  return todo.token ? { ...step, token: todo.token } : step
}

export function stepsLeft({ todos, appointments, designDateChanges }: ShareTodosLeft, currentToken: string, today: string): NextStep[] {
  const canDoNow = (entry: ClientTodoEntry) => entry.type !== 'todo' || (entry.todo.token ? entry.todo.token !== currentToken : answeredOnProgressPage.has(entry.todo.kind))
  return clientTodoEntries(todos, appointments ?? [], designDateChanges ?? [], today).filter(canDoNow).map(stepFor)
}

export function clientTodoDueText(todo: ClientTodo): string {
  if ((todo.signFrom ?? '') > todayInTaipei()) {
    return `可以先看，${formatDay(todo.signFrom ?? '')}起簽名`
  }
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
