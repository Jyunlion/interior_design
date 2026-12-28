import type { FirstMeetingAnswer } from '../api/types.ts'
import { clear } from './localDrafts.ts'
import { isFields, load, store } from './deviceStore.ts'

export type UnsavedMeetingAnswers = Record<string, { basis: string; answer: FirstMeetingAnswer }>

function meetingAnswersKey(caseId: number): string {
  return `firstMeeting:${caseId}`
}

function isMeetingAnswer(value: unknown): value is FirstMeetingAnswer {
  return isFields(value) && ['key', 'value', 'note'].every((field) => typeof value[field] === 'string') && Array.isArray(value.picked) && typeof value.skipped === 'boolean'
}

export function loadUnsavedMeetingAnswers(caseId: number): UnsavedMeetingAnswers {
  return load<UnsavedMeetingAnswers>(meetingAnswersKey(caseId), (v) => Object.values(v).every((entry) => isFields(entry) && typeof entry.basis === 'string' && isMeetingAnswer(entry.answer))) ?? {}
}

export function saveUnsavedMeetingAnswers(caseId: number, unsaved: UnsavedMeetingAnswers): void {
  if (Object.keys(unsaved).length === 0) {
    clear(meetingAnswersKey(caseId))
    return
  }
  store(meetingAnswersKey(caseId), unsaved)
}
