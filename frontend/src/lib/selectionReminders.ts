import type { CaseClientTodo, CaseSummary, MaterialOrder, Selection, SelectionToOrder } from '../api/types.ts'
import { canRemindTodo, remindedRecently } from './clientTodoReminders.ts'
import { hasWarning, materialOrderArrived } from './materialOrders.ts'
import { dueDecisions, dueDecisionText } from './selectionDecisions.ts'
import { defaultChoice, orderDay, ordersToSend } from './selectionOrders.ts'
import { draftGroups, rejectedPlaces, unbilledDifferences } from './selections.ts'

export type MissingTrade = { selection: Selection; trade: string }

export type SelectionReminder =
  | { kind: 'late'; orders: MaterialOrder[] }
  | { kind: 'changed'; orders: MaterialOrder[] }
  | { kind: 'order'; toOrder: SelectionToOrder[]; urgent: boolean; beforeSigning?: boolean }
  | { kind: 'waiting'; count: number; todo: CaseClientTodo; due: boolean }
  | { kind: 'ask'; count: number; due: boolean }
  | { kind: 'redo'; places: Selection[] }
  | { kind: 'price'; priced: Selection[] }
  | { kind: 'trade'; missing: MissingTrade[] }
  | { kind: 'items'; count: number }
  | { kind: 'sizes'; count: number }

export type SelectionFacts = {
  selections: Selection[]
  orders: MaterialOrder[]
  toOrder: SelectionToOrder[]
  waiting: CaseClientTodo | null | undefined
  missing: MissingTrade[]
  beforeSigning?: boolean
  summary?: Pick<CaseSummary, 'clientItemsDue' | 'sizesToReview'>
}

function clientAnswer({ selections, waiting }: SelectionFacts, today: string): SelectionReminder[] {
  const groups = draftGroups(selections)
  if (groups.length === 0 || waiting === undefined) {
    return []
  }
  const due = dueDecisions(waiting?.decisions, today).length > 0
  if (!waiting?.token || !waiting.since) {
    return [{ kind: 'ask', count: groups.length, due }]
  }
  const unasked = groups.filter(({ options }) => options.every((option) => option.unasked)).length
  const asked = groups.length - unasked
  const todo = unasked > 0 ? { ...waiting, count: asked } : waiting
  return [
    ...(asked > 0 ? [{ kind: 'waiting', count: asked, todo, due: due || canRemindTodo(waiting, today) } as const] : []),
    ...(unasked > 0 ? [{ kind: 'ask', count: unasked, due } as const] : []),
  ]
}

const urgency: Record<SelectionReminder['kind'], number> = { late: 0, changed: 1, order: 2, waiting: 3, ask: 3, redo: 4, price: 5, trade: 6, items: 7, sizes: 8 }
const notUrgent = 9

function rank(reminder: SelectionReminder): number {
  const canWait = (reminder.kind === 'order' && !reminder.urgent) || (reminder.kind === 'waiting' && !reminder.due)
  return canWait ? notUrgent + urgency[reminder.kind] : urgency[reminder.kind]
}

export function selectionReminders(facts: SelectionFacts, today: string): SelectionReminder[] {
  const { selections, orders, missing, summary } = facts
  const toOrder = facts.toOrder.filter(({ changing }) => !changing)
  const open = orders.filter((order) => !materialOrderArrived(order))
  const late = open.filter((order) => order.warnings.length > 0)
  const changed = open.filter((order) => order.selectionState)
  const places = rejectedPlaces(selections)
  const priced = unbilledDifferences(selections)
  const itemsDue = summary?.clientItemsDue ?? 0
  const sizes = summary?.sizesToReview ?? 0
  const found: SelectionReminder[] = [
    ...(late.length > 0 ? [{ kind: 'late', orders: late } as const] : []),
    ...(changed.length > 0 ? [{ kind: 'changed', orders: changed } as const] : []),
    ...(toOrder.length > 0 ? [{ kind: 'order', toOrder, urgent: toOrder.some((selection) => orderDay(selection, today).urgent), beforeSigning: facts.beforeSigning } as const] : []),
    ...clientAnswer(facts, today),
    ...(places.length > 0 ? [{ kind: 'redo', places } as const] : []),
    ...(priced.length > 0 ? [{ kind: 'price', priced } as const] : []),
    ...(missing.length > 0 ? [{ kind: 'trade', missing } as const] : []),
    ...(itemsDue > 0 ? [{ kind: 'items', count: itemsDue } as const] : []),
    ...(sizes > 0 ? [{ kind: 'sizes', count: sizes } as const] : []),
  ]
  return found.sort((a, b) => rank(a) - rank(b))
}

export function reminderText(reminder: SelectionReminder): string {
  switch (reminder.kind) {
    case 'late':
      return reminder.orders.some((order) => hasWarning(order, 'overdue')) ? `${reminder.orders.length} 項逾期未到` : `${reminder.orders.length} 項趕不上進場`
    case 'changed':
      return `${reminder.orders.length} 項要跟廠商改單`
    case 'order':
      return `${reminder.toOrder.length} 項${reminder.urgent ? '該下訂' : reminder.beforeSigning ? '選好了，報價簽完再下訂' : '還沒下訂'}`
    case 'waiting':
      return `${reminder.count} 項等業主選`
    case 'ask':
      return `${reminder.count} 項還沒請業主選`
    case 'redo':
      return `${reminder.places.length} 項業主都不喜歡`
    case 'price':
      return `${reminder.priced.length} 項有價差`
    case 'trade':
      return `${reminder.missing.length} 項沒設工種`
    case 'items':
      return `${reminder.count} 項自備品快到期`
    case 'sizes':
      return `${reminder.count} 項家電尺寸改過`
  }
}

export function waitingText({ todo, count }: Extract<SelectionReminder, { kind: 'waiting' }>, today: string): string {
  return [todo.waitingDays > 0 && `已等業主 ${todo.waitingDays} 天`, `還有 ${todo.count ?? count} 項沒選`, dueDecisionText(todo.decisions, today)].filter(Boolean).join('，')
}

export type SelectionNextStep = 'add' | 'ask' | 'remind' | 'order'

export function selectionNextStep(reminders: SelectionReminder[], orders: MaterialOrder[], today: string): SelectionNextStep {
  const order = reminders.find((reminder) => reminder.kind === 'order')
  const waiting = reminders.find((reminder) => reminder.kind === 'waiting')
  if (order?.urgent) {
    return 'order'
  }
  if (waiting?.due && canRemindTodo(waiting.todo, today) && !remindedRecently(waiting.todo, today) && ordersToSend(orders, today).length === 0) {
    return 'remind'
  }
  if (reminders.some(({ kind }) => kind === 'ask')) {
    return 'ask'
  }
  return !order?.beforeSigning && order?.toOrder.some((selection) => defaultChoice(selection) === 'order') ? 'order' : 'add'
}
