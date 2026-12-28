import type { CrewTakeOver, ShareCrew, ShareTakeOver } from '../api/types.ts'
import { taipeiDay } from './dateText.ts'
import { formatShortDateTime } from './format.ts'

export function asksTakeOver({ takeOver }: Pick<ShareCrew, 'takeOver'>): boolean {
  return takeOver !== undefined && !takeOver.answer
}

export function takeOverAnswerText(afterTrade: string, { by, at, reported, withdrawn }: NonNullable<ShareTakeOver['answer']>, today: string): string {
  const time = formatShortDateTime(at)
  const when = taipeiDay(at) === today ? time.split(' ').at(-1) : time
  const result = withdrawn ? '回報的問題已撤回' : reported ? '有問題，已告訴設計師' : '都沒問題'
  return `✓ ${when} ${by}看過${afterTrade}做好的地方，${result}`
}

export function takeOverResult({ fine, issueId, withdrawn }: CrewTakeOver): string {
  if (withdrawn) {
    return '回報的問題已撤回'
  }
  if (issueId === undefined) {
    return '都沒問題'
  }
  return fine ? '先按沒問題，後來回報有問題' : '回報有問題'
}
