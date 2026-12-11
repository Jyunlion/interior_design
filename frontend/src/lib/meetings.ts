import type { Case, MeetingNote } from '../api/types.ts'
import { clientGreeting } from './clientMessages.ts'
import { formatDay } from './schedule.ts'

export function meetingMessage(caseData: Pick<Case, 'name' | 'clientName'>, note: Pick<MeetingNote, 'heldOn' | 'title'>): string {
  return `${clientGreeting(caseData)}，${formatDay(note.heldOn)}「${caseData.name}」${note.title}的討論結果整理好了，請點連結確認內容沒問題：`
}
