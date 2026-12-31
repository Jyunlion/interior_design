import type { ChangeOrder, ChangeOrderRef, ChangeOrderStatus } from '../api/types.ts'

const states: Record<ChangeOrderStatus, string> = { draft: '草稿，還沒傳', sent: '等業主簽', approved: '業主已簽', rejected: '業主又退回' }

export function revisedByText({ number, status }: ChangeOrderRef): string {
  return `已改成 #${number}（${states[status]}）`
}

export function leftOutLines(declined: Pick<ChangeOrder, 'items'>, revision: Pick<ChangeOrder, 'items'>): string[] {
  const kept = new Set(revision.items.map(({ selectionId }) => selectionId))
  return declined.items.filter(({ selectionId }) => selectionId && !kept.has(selectionId)).map(({ name }) => name)
}

export function readLeftOut(state: unknown): string[] {
  const leftOut = typeof state === 'object' && state !== null && 'leftOut' in state ? state.leftOut : null
  return Array.isArray(leftOut) ? leftOut.filter((name) => typeof name === 'string') : []
}
