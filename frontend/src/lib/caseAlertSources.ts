import type { CaseClientTodo, CrewClaim, CrewRequest, Todo } from '../api/types.ts'
import { sentTodos, waitingClientAnchor } from './attention.ts'
import type { CaseAlert, CaseAlertSource } from './caseAlerts.ts'
import { billedKinds, clientTodoActions, clientTodoDetail, waitingText } from './clientTodoText.ts'
import { crewClaimsAnchor } from './crewClaims.ts'
import { crewRequestsAnchor, requestSummary } from './crewRequests.ts'
import { formatMoney } from './format.ts'
import { addDays } from './schedule.ts'
import { datedDecisions, firstDecideDay } from './selectionDecisions.ts'
import { selectionTitle } from './selections.ts'
import { caseTodosAnchor } from './todos.ts'
import { unsentTodoText } from './unsentShares.ts'

const todoWindowDays = 7

function sum(entries: { amount?: number }[]): number {
  return entries.reduce((total, entry) => total + (entry.amount ?? 0), 0)
}

function earliest(todos: CaseClientTodo[]): string | undefined {
  return todos.map((todo) => todo.dueOn ?? '').filter(Boolean).sort()[0]
}

function billedNote(main: CaseClientTodo[], later: CaseClientTodo[]): string {
  const unopened = main.filter((todo) => !todo.unsent && !todo.openedAt).length
  const waiting = main.length === 1 ? waitingText(main[0]) : unopened > 0 ? `${unopened} 筆業主還沒開連結` : ''
  return [waiting, later.length > 0 ? `另有 ${later.length} 筆 ${formatMoney(sum(later))} 還沒到期` : ''].filter(Boolean).join('・')
}

function billedAlert(billed: CaseClientTodo[]): CaseAlert[] {
  if (billed.length === 0) {
    return []
  }
  const overdue = billed.filter((todo) => todo.overdue)
  const main = overdue.length > 0 ? overdue : billed
  const later = billed.filter((todo) => !main.includes(todo))
  return [
    {
      key: overdue.length > 0 ? 'overduePayments' : 'payments',
      title: overdue.length > 0 ? `請款逾期未付 ${main.length} 筆` : `等業主付款 ${main.length} 筆`,
      amount: sum(main),
      note: billedNote(main, later),
      opens: { tab: 'payments' },
      like: 'billing',
      dueOn: earliest(main),
      overdue: overdue.length > 0,
      money: true,
    },
  ]
}

function clientTodoTitle(todo: CaseClientTodo): string {
  if (todo.kind === 'task') {
    return `等業主：${todo.title}`
  }
  return todo.unsent ? unsentTodoText(todo) : `等業主${clientTodoActions[todo.kind]}`
}

function clientTodoShort(todo: CaseClientTodo): string {
  if (todo.unsent) {
    return todo.edited ? '還沒傳的修改' : '還沒傳的連結'
  }
  return todo.kind === 'task' ? todo.title : clientTodoActions[todo.kind]
}

function clientTodoTiming(todo: CaseClientTodo): string | undefined {
  if (firstDecideDay(todo.decisions)) {
    return undefined
  }
  if (todo.dueOn) {
    return todo.overdue && (todo.kind === 'quote' || todo.kind === 'design_agreement') ? '已過期' : undefined
  }
  return todo.waitingDays > 0 ? `已等 ${todo.waitingDays} 天` : undefined
}

function alertDetail(todo: CaseClientTodo): string {
  return [todoDetail(todo), todo.unsent ? '' : unsentTodoText(todo)].filter(Boolean).join('・')
}

function todoDetail(todo: CaseClientTodo): string {
  const dated = datedDecisions(todo.decisions)
  if (dated.length === 0) {
    return clientTodoDetail(todo)
  }
  return `${clientTodoDetail(todo)}，${dated.length === 1 ? selectionTitle(dated[0]) : `${selectionTitle(dated[0])}等 ${dated.length} 項`}要先決定`
}

export function clientTodoAlerts(todos: CaseClientTodo[]): CaseAlert[] {
  const billed = todos.filter((todo) => billedKinds.includes(todo.kind) && !todo.transferReported)
  const others = todos.filter((todo) => !billedKinds.includes(todo.kind))
  const total = sentTodos(todos).length || undefined
  return [
    ...billedAlert(billed),
    ...others.map((todo) => ({
      key: `client-${todo.kind}-${todo.targetId}`,
      title: clientTodoTitle(todo),
      note: todo.kind === 'task' ? undefined : alertDetail(todo),
      opens: { section: waitingClientAnchor } as const,
      like: 'remind' as const,
      dueOn: todo.dueOn || firstDecideDay(todo.decisions),
      overdue: todo.overdue,
      timing: clientTodoTiming(todo),
      waitingDays: todo.waitingDays,
      line: { kind: 'client', all: '等業主處理', name: clientTodoTitle(todo), short: clientTodoShort(todo), detail: todo.kind === 'task' ? '' : alertDetail(todo), total },
    })),
  ]
}

export function dueTodoAlerts(todos: Todo[], today: string): CaseAlert[] {
  return todos
    .filter((todo) => !todo.doneAt && !todo.forClient && todo.dueOn && todo.dueOn <= addDays(today, todoWindowDays))
    .map((todo) => ({
      key: `todo-${todo.id}`,
      title: `待辦：${todo.title}`,
      opens: { section: caseTodosAnchor } as const,
      dueOn: todo.dueOn,
      line: { kind: 'todo', all: '待辦', name: `待辦：${todo.title.trim()}`, short: todo.title.trim(), detail: '' },
    }))
}

export function crewRequestAlerts(requests: CrewRequest[], today: string): CaseAlert[] {
  return requests
    .filter((request) => request.status === 'open')
    .map((request) => ({
      key: `crew-request-${request.id}`,
      title: requestSummary(request),
      note: `師傅要的東西・${request.trade} ${request.requester}`,
      opens: { section: crewRequestsAnchor } as const,
      like: 'crewReadiness' as const,
      dueOn: request.neededOn || undefined,
      onSite: Boolean(request.neededOn) && request.neededOn <= addDays(today, 1),
      line: { kind: 'crew-request', all: '師傅要的東西', name: `師傅要的：${request.item.trim()}`, short: request.item.trim(), detail: `${request.trade} ${request.requester}` },
    }))
}

export function crewClaimAlerts(waiting: CrewClaim[]): CaseAlert[] {
  return waiting.length > 0
    ? [{ key: 'crewClaims', title: `師傅請款 ${waiting.length} 筆`, amount: sum(waiting), opens: { section: crewClaimsAnchor }, like: 'crewClaims', timing: '待核對', money: true }]
    : []
}

export function settlementAlerts(caseId: number, needed: boolean): CaseAlert[] {
  return needed ? [{ key: 'settlement', title: '驗收已簽，可以產生結算單了', opens: { to: `/cases/${caseId}/settlement` }, like: 'billing', money: true }] : []
}

export type ReportedAlerts = Partial<Record<CaseAlertSource, CaseAlert[]>>

export function mergeCaseAlerts(summaryAlerts: CaseAlert[], reported: ReportedAlerts): CaseAlert[] {
  const rows = Object.values(reported).flat()
  const replaced = new Set(rows.map((alert) => alert.key))
  return [...summaryAlerts.filter((alert) => !replaced.has(alert.key) && !(alert.until && reported[alert.until]?.length)), ...rows]
}
