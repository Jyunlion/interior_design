import type { ClientList, ListConfirmation, ListNoteInput } from '../api/types.ts'
import { spaceNames } from './measurements.ts'

export const wholeHome = '全室'
export const maxListSpace = 20
export const maxListNote = 200
export const maxClientAdditions = 20

export type SharedListState = { awaiting: boolean; unsent?: boolean; sentLines?: unknown[]; sentAt: string | null; shareToken: string; confirmations: Pick<ListConfirmation<unknown>, 'version' | 'confirmedBy' | 'confirmedAt'>[] }

export function foldText(text: string): string {
  return text.replace(/\s+/g, '').toLowerCase()
}

export function groupBySpace<T extends { space: string }>(lines: T[]): { space: string; lines: T[] }[] {
  const groups = new Map<string, T[]>()
  for (const line of lines) {
    groups.set(line.space, [...(groups.get(line.space) ?? []), line])
  }
  return [...groups].map(([space, grouped]) => ({ space, lines: grouped }))
}

export function spaceChoices(used: string[], rooms: string[] = []): string[] {
  return [...new Set([...rooms, ...spaceNames, wholeHome, ...used])]
}

export function listChanges<L extends { id: number }>(before: L[], after: L[], title: (line: L) => string, lineChanges: (before: L, after: L) => string[]): string[] {
  const changed = after.flatMap((line) => {
    const previous = before.find(({ id }) => id === line.id)
    return previous ? lineChanges(previous, line) : [`新增「${title(line)}」`]
  })
  const removed = before.filter(({ id }) => !after.some((line) => line.id === id)).map((line) => `拿掉「${title(line)}」`)
  return [...changed, ...removed]
}

export function changedNotes<L extends { id: number }>(lines: L[], notes: Record<string, string>, noteOf: (line: L) => string): ListNoteInput[] {
  return lines.flatMap((line) => {
    const typed = notes[line.id]?.trim()
    return typed === undefined || typed === noteOf(line) ? [] : [{ id: line.id, note: typed }]
  })
}

export function confirmLabel(name: string, first: boolean, additions: number, notes: number): string {
  const extra = additions + notes
  if (first) {
    return extra > 0 ? `確認清單，並送出補充 ${extra} 項` : `確認這份${name}`
  }
  return `送出補充${extra > 0 ? ` ${extra} 項` : ''}`
}

export type ListWording<L> = { title: (line: L) => string; noteOf: (line: L) => string; changes: (before: L[], after: L[]) => string[] }

export type RefusedList = { changes: string[]; lostNotes: string[]; confirmedBy: string }

export function reviewRefusal<L extends { id: number }>(shown: ClientList<L>, latest: ClientList<L>, notes: Record<string, string>, { title, noteOf, changes }: ListWording<L>): RefusedList {
  const gone = shown.lines.filter(({ id }) => !latest.lines.some((line) => line.id === id))
  return {
    changes: changes(shown.lines, latest.lines),
    lostNotes: changedNotes(gone, notes, noteOf).map(({ id, note }) => `「${title(gone.find((line) => line.id === id)!)}」的備註「${note}」`),
    confirmedBy: (latest.confirmed?.version ?? 0) > (shown.confirmed?.version ?? 0) ? (latest.confirmed?.confirmedBy ?? '') : '',
  }
}

export function editedSinceSent({ unsent, sentLines }: Pick<SharedListState, 'unsent' | 'sentLines'>): boolean {
  return Boolean(unsent && sentLines)
}

export function sendLabel(list: Pick<SharedListState, 'awaiting' | 'sentAt' | 'unsent' | 'sentLines'>): string {
  if (editedSinceSent(list)) {
    return '把修改傳給業主'
  }
  if (!list.awaiting) {
    return '開啟業主連結'
  }
  return list.sentAt ? '再傳一次給業主' : '傳給業主確認'
}

export function listStatus({ awaiting, sentAt, unsent, sentLines }: Pick<SharedListState, 'awaiting' | 'sentAt' | 'unsent' | 'sentLines'>): { status: string; label: string } {
  if (editedSinceSent({ unsent, sentLines })) {
    return { status: 'draft', label: '有修改還沒傳' }
  }
  if (!awaiting) {
    return { status: 'confirmed', label: '業主已確認' }
  }
  return sentAt ? { status: 'sent', label: '等業主確認' } : { status: 'draft', label: '還沒傳給業主' }
}

export type ListKind = 'needs' | 'outlets' | 'cabinets'

export function listPath(kind: ListKind, caseId: number): string {
  return `/cases/${caseId}/${kind}`
}
