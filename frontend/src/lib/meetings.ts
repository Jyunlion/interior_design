import type { Case, MeetingNote } from '../api/types.ts'
import { formatDay } from './dateText.ts'
import { toCaseClient } from './myWords.ts'

export function meetingMessage(caseData: Pick<Case, 'name' | 'clientName'>, note: Pick<MeetingNote, 'heldOn' | 'title'>): string {
  return toCaseClient(caseData, `${formatDay(note.heldOn)}「${caseData.name}」${note.title}的討論結果整理好了，請點連結確認內容沒問題：`)
}
