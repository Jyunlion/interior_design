import type { LaterItem, LaterItems } from '../api/types.ts'

export type LaterGroup = { title: string; items: LaterItem[] }

export function waitingItems(items: LaterItem[]): LaterItem[] {
  return items.filter(({ used }) => !used)
}

export function laterGroups(later: LaterItems | null): LaterGroup[] {
  const own = waitingItems(later?.items ?? [])
  const earlier = (later?.earlier ?? []).map(({ caseName, items }) => ({ title: `「${caseName}」那案`, items: waitingItems(items) }))
  return [{ title: '這個案子', items: own }, ...earlier].filter(({ items }) => items.length > 0)
}

export function usedText({ used }: LaterItem, caseId: number): string {
  if (!used) {
    return ''
  }
  if (used.kind === 'change_order') {
    return `已放進變更單 #${used.number}`
  }
  return used.caseId === caseId ? `已放回第 ${used.number} 版` : `已放進「${used.caseName}」`
}

export function usedPath({ kind, id }: NonNullable<LaterItem['used']>): string {
  return kind === 'change_order' ? `/change-orders/${id}` : `/quotes/${id}`
}
