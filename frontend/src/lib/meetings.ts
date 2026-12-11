import type { Case, MeetingNote } from '../api/types.ts'
import { formatDay } from './schedule.ts'

export function meetingMessage(caseData: Pick<Case, 'name' | 'clientName'>, note: Pick<MeetingNote, 'heldOn' | 'title'>): string {
  return `${caseData.clientName || '您好'}，${formatDay(note.heldOn)}「${caseData.name}」${note.title}的討論結果整理好了，請點連結確認內容沒問題：`
}
