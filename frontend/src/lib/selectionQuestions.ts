import type { ClientRequest } from '../api/types.ts'
import type { SelectionGroup } from './selections.ts'

export function questionsAbout({ title, options }: Pick<SelectionGroup, 'title' | 'options'>, questions: ClientRequest[]): ClientRequest[] {
  return questions.filter(({ sourceId, location }) => location === title || options.some(({ id }) => id === sourceId))
}

export function otherQuestions(groups: SelectionGroup[], questions: ClientRequest[]): ClientRequest[] {
  const shown = new Set(groups.flatMap((group) => questionsAbout(group, questions)))
  return questions.filter((question) => !shown.has(question))
}
