import type { ClientList, ListAsk, ListConfirmation, ListNoteInput } from '../api/types.ts'

export const wholeHome = '全室'
export const maxListSpace = 20
export const maxListNote = 200
export const maxListAsk = 500
export const maxClientAdditions = 20

export type SharedListState = { awaiting: boolean; unsent?: boolean; sentLines?: unknown[]; sentAt: string | null; ask?: ListAsk<unknown>; shareToken: string; confirmations: Pick<ListConfirmation<unknown>, 'version' | 'confirmedBy' | 'confirmedAt'>[] }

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

export function listDetail(lines: { space: string }[], changed: boolean): string {
  const spaces = groupBySpace(lines).map(({ space }) => space)
  return [changed && '有改動', lines.length > 0 && `${lines.length} 項`, spaces.join('、')].filter(Boolean).join('・')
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

export const askChangeLabel = '這份還要改，請設計師修改'

export function confirmLabel(name: string, first: boolean, additions: number, notes: number, settled?: number): string {
  const extra = additions > 0 ? `，並送出補充 ${additions} 項` : ''
  if (notes > 0) {
    return settled === undefined ? '照這份做，備註供參考' : `照定好的 ${settled} 項做，備註供參考`
  }
  if (!first) {
    return `送出補充${additions > 0 ? ` ${additions} 項` : ''}`
  }
  if (settled !== undefined) {
    return `確認定好的 ${settled} 項${extra}`
  }
  return additions > 0 ? `確認清單${extra}` : `確認這份${name}`
}

export type ListWording<L> = { title: (line: L) => string; noteOf: (line: L) => string; changes: (before: L[], after: L[]) => string[] }

export function askedLines<L extends { id: number; addedByClient: boolean }>({ lines, lineIds }: ListAsk<L>, { title, noteOf }: Pick<ListWording<L>, 'title' | 'noteOf'>): string[] {
  return lines.filter(({ id }) => lineIds.includes(id)).map((line) => {
    if (noteOf(line)) {
      return `${title(line)}：${noteOf(line)}`
    }
    return line.addedByClient ? `想加「${title(line)}」` : `拿掉「${title(line)}」的備註`
  })
}

export type RefusedList = { changes: string[]; lostNotes: string[]; confirmedBy: string; askedBy: string }

export function reviewRefusal<L extends { id: number }>(shown: ClientList<L>, latest: ClientList<L>, notes: Record<string, string>, { title, noteOf, changes }: ListWording<L>): RefusedList {
  const gone = shown.lines.filter(({ id }) => !latest.lines.some((line) => line.id === id))
  return {
    changes: changes(shown.lines, latest.lines),
    lostNotes: changedNotes(gone, notes, noteOf).map(({ id, note }) => `「${title(gone.find((line) => line.id === id)!)}」的備註「${note}」`),
    confirmedBy: (latest.confirmed?.version ?? 0) > (shown.confirmed?.version ?? 0) ? (latest.confirmed?.confirmedBy ?? '') : '',
    askedBy: latest.ask && !latest.ask.answered && latest.ask.askedAt !== shown.ask?.askedAt ? latest.ask.askedBy : '',
  }
}

export function editedSinceSent({ unsent, sentLines }: Pick<SharedListState, 'unsent' | 'sentLines'>): boolean {
  return Boolean(unsent && sentLines)
}

type StatusFields = Pick<SharedListState, 'awaiting' | 'sentAt' | 'unsent' | 'sentLines' | 'ask'>

export function waitsForChange({ ask }: Pick<SharedListState, 'ask'>): boolean {
  return Boolean(ask && !ask.answered)
}

export type Decided = { open: number; total: number }

const allDecided: Decided = { open: 0, total: 0 }

function nothingDecided({ open, total }: Decided): boolean {
  return open > 0 && open === total
}

export function sendLabel(list: StatusFields, decided = allDecided): string {
  if (editedSinceSent(list)) {
    return '把修改傳給業主'
  }
  if (!list.awaiting) {
    return '開啟業主連結'
  }
  if (waitsForChange(list)) {
    return '再傳給業主確認'
  }
  if (list.sentAt) {
    return '再傳一次給業主'
  }
  if (nothingDecided(decided)) {
    return '先傳給業主看'
  }
  return decided.open > 0 ? `先請業主確認 ${decided.total - decided.open} 項` : '傳給業主確認'
}

export function listStatus({ awaiting, sentAt, unsent, sentLines, ask }: StatusFields, decided = allDecided): { status: string; label: string } {
  if (editedSinceSent({ unsent, sentLines })) {
    return { status: 'draft', label: '有修改還沒傳' }
  }
  if (waitsForChange({ ask })) {
    return { status: 'rejected', label: '業主請你修改' }
  }
  if (!awaiting && decided.open > 0) {
    return { status: 'partial', label: `業主已確認，還有 ${decided.open} 項沒定` }
  }
  if (!awaiting) {
    return { status: 'confirmed', label: '業主已確認' }
  }
  if (sentAt && nothingDecided(decided)) {
    return { status: 'partial', label: `已傳給業主看，${decided.open} 項都還沒定` }
  }
  return sentAt ? { status: 'sent', label: '等業主確認' } : { status: 'draft', label: '還沒傳給業主' }
}
