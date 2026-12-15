import type { CrewWorkItem } from '../api/types.ts'
import { formatQuantity } from './format.ts'

function itemIdentity(item: CrewWorkItem): string {
  return `${item.name.trim()}\u0000${item.unit.trim()}`
}

export function cancelledQuoteItems(items: CrewWorkItem[]): Map<string, number> {
  const totals = new Map<string, number>()
  const deductedBy = new Map<string, number>()
  for (const item of items) {
    const identity = itemIdentity(item)
    totals.set(identity, (totals.get(identity) ?? 0) + item.quantityMilli)
    if (item.quantityMilli < 0 && item.changeOrderNumber > 0) {
      deductedBy.set(identity, Math.max(deductedBy.get(identity) ?? 0, item.changeOrderNumber))
    }
  }
  const cancelled = new Map<string, number>()
  for (const item of items) {
    const identity = itemIdentity(item)
    const changeOrder = deductedBy.get(identity)
    if (item.changeOrderNumber === 0 && item.quantityMilli > 0 && changeOrder && (totals.get(identity) ?? 0) <= 0) {
      cancelled.set(item.key, changeOrder)
    }
  }
  return cancelled
}

export function crewChecklist(items: CrewWorkItem[]): CrewWorkItem[] {
  const cancelled = cancelledQuoteItems(items)
  return items.filter((item) => item.quantityMilli >= 0 && !cancelled.has(item.key))
}

export function crewToDo(items: CrewWorkItem[]): CrewWorkItem[] {
  const cancelled = cancelledQuoteItems(items)
  return items.filter((item) => item.quantityMilli > 0 && !cancelled.has(item.key))
}

export type CrewWorkProgress = { done: ReadonlySet<string>; unfinished: ReadonlySet<string>; label: string }

export function crewWorkProgress(items: CrewWorkItem[], unfinishedKeys: string[]): CrewWorkProgress {
  const toDo = crewToDo(items)
  const reported = new Set(unfinishedKeys)
  const unfinished = new Set(toDo.filter((item) => reported.has(item.key)).map((item) => item.key))
  const done = new Set(toDo.filter((item) => !reported.has(item.key)).map((item) => item.key))
  const label = unfinished.size === 0 ? `${done.size} 項都完成` : `${done.size} 項完成・${unfinished.size} 項還沒完成`
  return { done, unfinished, label }
}

export const maxMessageWorkItems = 8

export function crewWorkLine(items: CrewWorkItem[]): string {
  const toDo = crewToDo(items)
  if (toDo.length === 0) {
    return ''
  }
  const names = toDo.slice(0, maxMessageWorkItems).map((item) => `${item.name.trim()} ${formatQuantity(item.quantityMilli)}${item.unit.trim()}`)
  const rest = toDo.length > maxMessageWorkItems ? ` 等 ${toDo.length} 項` : ''
  return `施工項目：${names.join('、')}${rest}`
}
