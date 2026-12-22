import type { Selection, SelectionAnswers } from '../api/types.ts'
import type { SelectionGroup } from './selections.ts'

export type ItemAnswer = { pick?: number; none: boolean; comment: string }

export type AnsweredItem = { group: SelectionGroup; answer: ItemAnswer; picked?: Selection }

export function itemAnswer(group: SelectionGroup, answer: ItemAnswer | undefined): ItemAnswer {
  if (answer) {
    return answer
  }
  return { pick: group.options.length === 1 ? group.options[0].id : undefined, none: false, comment: '' }
}

export function answeredItems(groups: SelectionGroup[], answers: Record<string, ItemAnswer>): AnsweredItem[] {
  return groups.map((group) => {
    const answer = itemAnswer(group, answers[group.key])
    return { group, answer, picked: group.options.find((option) => option.id === answer.pick) }
  })
}

export function selectionAnswers(items: AnsweredItem[], priceTotal: number): SelectionAnswers {
  return {
    choices: items.flatMap(({ picked }) => (picked ? [picked.id] : [])),
    replies: items
      .filter(({ answer }) => answer.none || answer.comment.trim() !== '')
      .map(({ group, answer, picked }) => ({ selectionId: picked?.id ?? group.options[0].id, none: answer.none, comment: answer.comment.trim() })),
    priceTotal,
  }
}

export function submitLabel(total: number, rejected: number): string {
  if (rejected === 0) {
    return `確認這 ${total} 項選材`
  }
  return rejected === total ? `送出，請設計師再找 ${rejected} 項` : `確認 ${total - rejected} 項，另外 ${rejected} 項請設計師再找`
}
