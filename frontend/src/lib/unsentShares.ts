import type { CaseClientTodo, CaseSummary } from '../api/types.ts'

export type UnsentCount = { links: number; edits: number }

export const editUnsentText = '有修改還沒傳'

const linkUnsentText = '連結還沒傳'

export function unsentInSummaries(summaries: Pick<CaseSummary, 'unsentShares' | 'unsentEdits'>[]): UnsentCount {
  const edits = summaries.reduce((sum, summary) => sum + (summary.unsentEdits ?? 0), 0)
  return { edits, links: summaries.reduce((sum, summary) => sum + (summary.unsentShares ?? 0), 0) - edits }
}

export function unsentTitle({ links, edits }: UnsentCount): string {
  if (edits === 0) {
    return `連結做好了，還沒傳給業主 ${links} 份`
  }
  return links === 0 ? `有修改還沒傳給業主 ${edits} 份` : `連結或修改還沒傳給業主 ${links + edits} 份`
}

export function unsentParts({ links, edits }: UnsentCount): string[] {
  return [links > 0 && `${links} 份連結還沒傳`, edits > 0 && `${edits} 份修改還沒傳`].filter((part) => part !== false)
}

export function unsentDetail(summaries: Pick<CaseSummary, 'unsentShares' | 'unsentEdits' | 'unsentSharesBlocking'>[]): string {
  const count = unsentInSummaries(summaries)
  const listed = summaries.reduce((sum, summary) => sum + (summary.unsentSharesBlocking ?? 0), 0)
  return [count.links > 0 && count.edits > 0 ? unsentParts(count).join('、') : '', listed > 0 ? `另 ${listed} 份列在「進場前還缺東西」` : ''].filter(Boolean).join('・')
}

export function unsentTodoText({ unsent, edited }: Pick<CaseClientTodo, 'unsent' | 'edited'>): string {
  if (!unsent) {
    return edited ? editUnsentText : ''
  }
  return edited ? '業主確認過，之後的修改還沒傳' : `${linkUnsentText}給業主`
}

export function waitingHeadingNote(todos: Pick<CaseClientTodo, 'unsent' | 'edited'>[]): string {
  const count = (unsent: boolean, edited: boolean) => todos.filter((todo) => Boolean(todo.unsent) === unsent && Boolean(todo.edited) === edited).length
  const seenOld = count(false, true)
  const links = count(true, false)
  const edits = count(true, true)
  return [seenOld > 0 && `其中 ${seenOld} 件${editUnsentText}`, links > 0 && `另有 ${links} 件${linkUnsentText}`, edits > 0 && `另有 ${edits} 件修改還沒傳`].filter(Boolean).join('・')
}
