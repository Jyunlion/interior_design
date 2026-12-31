import type { ClientTodo, DesignDateChange, ShareAppointment, ShareTodosLeft } from '../api/types.ts'
import { clientTodoActions } from './clientTodoActions.ts'
import { todayInTaipei, unbrokenMoney, quantityText } from './format.ts'
import { decideText } from './decideText.ts'
import { formatDay, addDays, compareDue } from './dateText.ts'
import { clientItemsAnchor, itemSizesAnchor, type ListKind } from './casePlaces.ts'
import { clientFeedbackAnchor } from './clientFeedback.ts'
import { listNames } from './clientListNames.ts'
import { remainingAfterReports } from './installments.ts'
import { upcomingAppointments } from './appointmentDays.ts'

export type ClientTodoEntry = { key: string; date: string } & (
  | { type: 'todo'; todo: ClientTodo }
  | { type: 'appointment'; appointment: ShareAppointment }
  | { type: 'design_dates'; changes: DesignDateChange[] }
)

export const clientTodosTitleId = 'client-todos-title'

const urgentDays = 7
const expiringKinds = new Set<ClientTodo['kind']>(['quote', 'design_agreement'])

export function awaitsReply({ reply, agreed, moving }: Pick<ShareAppointment, 'reply' | 'agreed' | 'moving'>): boolean {
  return !reply && !agreed && !moving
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
    todo,
  }
}

function appointmentEntry(appointment: ShareAppointment): ClientTodoEntry {
  return { type: 'appointment', key: `appointment-${appointment.id}`, date: appointment.startsOn, appointment }
}

const urgencies = ['stops-work', 'on-site', 'soon', 'undated', 'later', 'optional'] as const

export function isOptional(entry: ClientTodoEntry): boolean {
  return entry.type === 'todo' && entry.todo.kind === 'feedback'
}

function urgencyOf(entry: ClientTodoEntry, today: string): (typeof urgencies)[number] {
  if (isOptional(entry)) {
    return 'optional'
  }
  if (entry.type === 'todo' && entry.todo.stopsWork) {
    return 'stops-work'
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

export function clientTodoTitle(todo: Pick<ClientTodo, 'kind' | 'asked' | 'revising' | 'toBuy'>): string {
  if (todo.revising) {
    return todo.kind === 'quote' ? '設計師正在改報價' : `設計師還在定${listNames[todo.kind as ListKind]}`
  }
  if (todo.toBuy) {
    return '您自己要買的'
  }
  if (todo.asked && todo.kind === 'settlement') {
    return '結算金額的疑問'
  }
  return todo.asked ? `已請設計師修改${todo.kind === 'proposal' ? '設計提案' : listNames[todo.kind as ListKind]}` : clientTodoActions[todo.kind]
}

export function askedText(kind: ClientTodo['kind']): string {
  return kind === 'settlement' ? '回覆後再請您簽名' : '改好會再請您確認'
}

export function clientTodoSubject(todo: ClientTodo): string {
  if (todo.revising && todo.kind !== 'quote') {
    return '現在還不用確認，定好會再傳給您'
  }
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

export const stopsWorkText = '這一項先停工，等您回覆才能繼續做'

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

export type NextStep = { key: string; title: string; detail: string; token?: string; place?: string }

export function todoAnchor(key: string): string {
  return `client-todo-${key}`
}

export const todoPlaces: Partial<Record<ClientTodo['kind'], string>> = { client_item: clientItemsAnchor, item_sizes: itemSizesAnchor, feedback: clientFeedbackAnchor }

const answeredOnProgressPage = new Set<ClientTodo['kind']>(['task', 'client_item', 'item_sizes', 'feedback'])

export function stepFor(entry: ClientTodoEntry, today: string): NextStep {
  if (entry.type === 'design_dates') {
    return { key: entry.key, title: '看改過的日期', place: todoAnchor(entry.key), detail: entry.changes.map((change) => change.name).join('、') }
  }
  if (entry.type === 'appointment') {
    return { key: entry.key, title: '請您到場', place: todoAnchor(entry.key), detail: `${entry.appointment.title}，${formatDay(entry.appointment.startsOn)}` }
  }
  const { todo } = entry
  const due = clientTodoDeadline(todo) || (entry.date && decideText(entry.date, today))
  const step = { key: todo.token ?? `${todo.kind}-${todo.id ?? todo.title}`, title: clientTodoTitle(todo), detail: [clientTodoSubject(todo), due].filter(Boolean).join('，') }
  return todo.token ? { ...step, token: todo.token } : { ...step, place: todoPlaces[todo.kind] ?? todoAnchor(entry.key) }
}

export function stepsLeft({ todos, appointments, designDateChanges }: ShareTodosLeft, currentToken: string, today: string): NextStep[] {
  const canDoNow = (entry: ClientTodoEntry) => entry.type !== 'todo' || (entry.todo.token ? entry.todo.token !== currentToken : answeredOnProgressPage.has(entry.todo.kind))
  return clientTodoEntries(todos, appointments ?? [], designDateChanges ?? [], today).filter(canDoNow).map((entry) => stepFor(entry, today))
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
  switch (todo.kind) {
    case 'quote':
      return `報價有效至 ${day}`
    case 'design_agreement':
      return `委託單有效至 ${day}`
    case 'client_item':
      if (todo.toBuy) {
        return `最早 ${day}要送到工地`
      }
      return todo.overdue ? '請儘快送到工地' : `請於 ${day}前送到工地`
    case 'task':
      return todo.overdue ? '請儘快完成，有困難請跟設計師說' : `請於 ${day}前完成`
    case 'change_order':
      return todo.overdue ? '請儘快回覆，工地才能接著做' : `請於 ${day}前回覆`
    default:
      return `付款期限 ${day}${paymentDayNote(todo)}`
  }
}

function paymentDayNote({ overdue, dueOn = '', dueChangedFrom = '' }: ClientTodo): string {
  const note = overdue ? '，付過了請回報' : ''
  return dueChangedFrom > dueOn ? `${note}，原訂 ${formatDay(dueChangedFrom)}` : note
}
