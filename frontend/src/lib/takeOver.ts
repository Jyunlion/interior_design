import type { CrewTakeOver, ShareCrew, ShareTakeOver } from '../api/types.ts'
import { taipeiDay } from './dateText.ts'
import { formatShortDateTime } from './format.ts'

export function asksTakeOver({ takeOver }: Pick<ShareCrew, 'takeOver'>): boolean {
  return takeOver !== undefined && !takeOver.answer
}

function outcomeText({ outcome, fixTrade = '' }: Pick<CrewTakeOver, 'outcome' | 'fixTrade'>, checker: string): string {
  switch (outcome) {
    case 'fixed':
      return `回報的地方${fixTrade}改好了`
    case 'fix_reported':
      return `回報的地方${fixTrade}說改好了，等${checker}看過`
    case 'handled':
      return `回報的地方${checker}處理了`
    default:
      return ''
  }
}

export function stillWrong({ issueId, withdrawn, outcome }: Pick<CrewTakeOver, 'issueId' | 'withdrawn' | 'outcome'>): boolean {
  return issueId !== undefined && !withdrawn && outcome !== 'fixed' && outcome !== 'handled'
}

export function takeOverAnswerText(afterTrade: string, { by, at, reported, withdrawn, ...later }: NonNullable<ShareTakeOver['answer']>, today: string): string {
  const time = formatShortDateTime(at)
  const when = taipeiDay(at) === today ? time.split(' ').at(-1) : time
  const result = withdrawn ? '回報的問題已撤回' : reported ? outcomeText(later, '設計師') || '有問題，已告訴設計師' : '都沒問題'
  return `✓ ${when} ${by}看過${afterTrade}做好的地方，${result}`
}

export function takeOverResult({ fine, issueId, withdrawn, ...later }: CrewTakeOver): string {
  if (withdrawn) {
    return '回報的問題已撤回'
  }
  if (issueId === undefined) {
    return '都沒問題'
  }
  return outcomeText(later, '你') || (fine ? '先按沒問題，後來回報有問題' : '回報有問題')
}
