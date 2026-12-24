import type { PunchItem, PunchRoom } from '../api/types.ts'
import { type ItemGroup, itemsByRoom } from './punchWalk.ts'
import { tradeKey } from './tradeKey.ts'

export type PunchState = 'reported' | 'open' | 'passed'

export const punchStates: Record<PunchState, string> = { reported: '師傅說好了', open: '待改善', passed: '複驗通過' }

export function punchStateOf({ status, fixReport }: Pick<PunchItem, 'status' | 'fixReport'>): PunchState {
  return status === 'fixed' ? 'passed' : fixReport ? 'reported' : 'open'
}

export type PunchGrouping = 'room' | 'trade'

const groupingKey = 'punchGrouping'

export function keptGrouping(): PunchGrouping {
  try {
    return localStorage.getItem(groupingKey) === 'trade' ? 'trade' : 'room'
  } catch {
    return 'room'
  }
}

export function keepGrouping(grouping: PunchGrouping): void {
  try {
    localStorage.setItem(groupingKey, grouping)
  } catch {
    return
  }
}

function itemsByTrade(items: PunchItem[]): ItemGroup[] {
  const groups = new Map<string, ItemGroup>()
  for (const item of items) {
    const key = tradeKey(item.trade)
    const group = groups.get(key) ?? { name: item.trade.trim() || '沒填工種', items: [] }
    groups.set(key, { ...group, items: [...group.items, item] })
  }
  return [...groups.values()]
}

const reportedFirst = (item: PunchItem) => (punchStateOf(item) === 'reported' ? 0 : 1)

export function openGroups(items: PunchItem[], rooms: PunchRoom[], grouping: PunchGrouping): ItemGroup[] {
  const open = items.filter(({ status }) => status === 'open')
  const groups = grouping === 'trade' ? itemsByTrade(open) : itemsByRoom(open, rooms)
  return groups
    .map((group) => ({ ...group, items: [...group.items].sort((a, b) => reportedFirst(a) - reportedFirst(b) || a.id - b.id) }))
    .sort((a, b) => reportedFirst(a.items[0]) - reportedFirst(b.items[0]))
}
