import type { Selection, SelectionAnswers } from '../api/types.ts'
import type { SelectionGroup } from './selections.ts'

export type ItemAnswer = { pick?: number; none: boolean; comment: string }

export type AnsweredItem = { group: SelectionGroup; answer: ItemAnswer; picked?: Selection }

export const unanswered: ItemAnswer = { none: false, comment: '' }

export function answeredItems(groups: SelectionGroup[], answers: Record<string, ItemAnswer>): AnsweredItem[] {
  return groups.flatMap((group) => {
    const answer = answers[group.key] ?? unanswered
    const picked = group.options.find((option) => option.id === answer.pick)
    return picked || answer.none ? [{ group, answer, picked }] : []
  })
}

export function selectionAnswers(items: AnsweredItem[]): SelectionAnswers {
  return {
    choices: items.flatMap(({ picked }) => (picked ? [picked.id] : [])),
    replies: items
      .filter(({ answer }) => answer.none || answer.comment.trim() !== '')
      .map(({ group, answer, picked }) => ({ selectionId: picked?.id ?? group.options[0].id, none: answer.none, comment: answer.comment.trim() })),
    seen: items.flatMap(({ group }) => group.options[0].fingerprint ?? []),
  }
}

export function submitLabel(total: number, answered: number, rejected: number, kept = 0): string {
  if (answered === 0) {
    return '送出選材回覆'
  }
  if (answered < total) {
    return `先送出已回覆的 ${answered} 項`
  }
  if (kept > 0) {
    if (rejected > 0) {
      return `送出這 ${total} 項回覆`
    }
    return kept === total ? '送出，維持原本的' : `確認 ${total - kept} 項，另外 ${kept} 項維持原本的`
  }
  if (rejected === 0) {
    return `確認這 ${total} 項選材`
  }
  return rejected === total ? `送出，請設計師再找 ${rejected} 項` : `確認 ${total - rejected} 項，另外 ${rejected} 項請設計師再找`
}
