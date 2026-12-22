import type { ClientNeeds, NeedAdditionInput, NeedLine, NeedNoteInput } from '../api/types.ts'
import { needChanges, needTitle } from './needs.ts'

export type NeedReply = { notes: Record<string, string>; added: NeedAdditionInput[]; draft: NeedAdditionInput }

export function changedNotes(lines: NeedLine[], notes: Record<string, string>): NeedNoteInput[] {
  return lines.flatMap(({ id, note }) => {
    const typed = notes[id]?.trim()
    return typed === undefined || typed === note ? [] : [{ id, note: typed }]
  })
}

export function allAdditions({ added, draft }: Pick<NeedReply, 'added' | 'draft'>): NeedAdditionInput[] {
  return draft.text.trim() ? [...added, { ...draft, text: draft.text.trim() }] : added
}

export function confirmLabel(first: boolean, additions: number, notes: number): string {
  const extra = additions + notes
  if (first) {
    return extra > 0 ? `確認清單，並送出補充 ${extra} 項` : '確認這份需求清單'
  }
  return `送出補充${extra > 0 ? ` ${extra} 項` : ''}`
}

export type RefusedNeeds = { changes: string[]; lostNotes: string[]; confirmedBy: string }

export function reviewRefusal(shown: ClientNeeds, latest: ClientNeeds, notes: Record<string, string>): RefusedNeeds {
  const gone = shown.lines.filter(({ id }) => !latest.lines.some((line) => line.id === id))
  return {
    changes: needChanges(shown.lines, latest.lines),
    lostNotes: changedNotes(gone, notes).map(({ id, note }) => `「${needTitle(gone.find((line) => line.id === id)!)}」的備註「${note}」`),
    confirmedBy: (latest.confirmed?.version ?? 0) > (shown.confirmed?.version ?? 0) ? (latest.confirmed?.confirmedBy ?? '') : '',
  }
}
