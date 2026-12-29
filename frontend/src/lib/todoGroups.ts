import type { ClientTodo, ClientTodoKind, ShareMoney } from '../api/types.ts'
import { type ClientTodoEntry, isOptional } from './clientTodoList.ts'
import { dueNow } from './dueNow.ts'
import { formatDay, addDays } from './dateText.ts'

export type TodoGroups = { urgent: ClientTodoEntry[]; first: ClientTodoEntry[]; rest: ClientTodoEntry[] }

const shownFirst = 2
const holdsUpWork = new Set<ClientTodoKind>(['change_order', 'quote', 'construction_contract'])
const handledKinds = new Set<ClientTodoKind>(['task', 'client_item', 'item_sizes', 'handover', 'feedback', 'payment', 'design_fee', 'advance'])

function dayHasCome({ date }: ClientTodoEntry, today: string): boolean {
  return date !== '' && date <= addDays(today, 1)
}

function canSign({ signFrom = '' }: ClientTodo, today: string): boolean {
  return signFrom <= today
}

function breaksOut(entry: ClientTodoEntry, today: string): boolean {
  if (isOptional(entry)) {
    return false
  }
  if (dayHasCome(entry, today)) {
    return true
  }
  return entry.type === 'todo' && (Boolean(entry.todo.dismissedReport) || (holdsUpWork.has(entry.todo.kind) && canSign(entry.todo, today)))
}

export function groupTodos(entries: ClientTodoEntry[], today: string, money?: ShareMoney): TodoGroups {
  const urgent = entries.filter((entry) => breaksOut(entry, today)).slice(0, shownFirst)
  const billed = new Set(money ? dueNow(money).due.flatMap(({ token }) => token ?? []) : [])
  const toPay = entries.filter((entry) => !urgent.includes(entry) && entry.type === 'todo' && billed.has(entry.todo.token ?? ''))
  const others = entries.filter((entry) => !urgent.includes(entry) && !toPay.includes(entry))
  const filled = [...urgent, ...toPay, ...others.slice(0, Math.max(0, shownFirst - urgent.length - toPay.length))]
  const left = entries.filter((entry) => !filled.includes(entry))
  return left.length > 1 ? { urgent, first: filled, rest: left } : { urgent, first: [...filled, ...left], rest: [] }
}

function asksForDecision(entry: ClientTodoEntry): boolean {
  return entry.type === 'todo' && !handledKinds.has(entry.todo.kind)
}

export function todosHeading(entries: ClientTodoEntry[]): string {
  if (entries.length === 0) {
    return '都處理好了，謝謝您'
  }
  if (entries.every(isOptional)) {
    return '有空再看'
  }
  const asked = entries.filter((entry) => !isOptional(entry))
  return `有 ${asked.length} 件想請您${asked.every(asksForDecision) ? '決定' : '處理'}`
}

export function restWhen(entries: ClientTodoEntry[], today: string): string {
  const dates = entries.filter((entry) => !isOptional(entry) && entry.date).map(({ date }) => date).sort()
  const come = dates.filter((date) => date < today).length
  const next = dates.find((date) => date >= today)
  return [come > 0 && `${come} 件請儘快`, next && `最近 ${formatDay(next)}`].filter(Boolean).join('，')
}
