import type { CrewWorkItem } from '../api/types.ts'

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
