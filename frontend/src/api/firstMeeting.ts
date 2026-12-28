import { firstMeetingAnswerInput, firstMeetingApplyInput, firstMeetingPhotosInput, firstMeetingQuestionInput, firstMeetingRetireInput } from './pageInputs.ts'
import type { FirstMeeting, FirstMeetingAnswer, FirstMeetingApplyInput, FirstMeetingPhotosInput, FirstMeetingQuestion } from './types.ts'
import { request } from './request.ts'

export const firstMeetingApi = {
  get: (caseId: number) => request<FirstMeeting>('GET', `/cases/${caseId}/first-meeting`),
  save: (caseId: number, answer: FirstMeetingAnswer) => request<FirstMeetingAnswer>('PUT', `/cases/${caseId}/first-meeting/answers`, firstMeetingAnswerInput(answer)),
  apply: (caseId: number, input: FirstMeetingApplyInput) => request<FirstMeeting>('POST', `/cases/${caseId}/first-meeting/apply`, firstMeetingApplyInput(input)),
  savePhotos: (caseId: number, input: FirstMeetingPhotosInput) => request<FirstMeeting>('POST', `/cases/${caseId}/first-meeting/photos`, firstMeetingPhotosInput(input)),
  addQuestion: (text: string) => request<FirstMeetingQuestion>('POST', '/first-meeting-questions', firstMeetingQuestionInput({ text })),
  retireQuestion: (id: number, retired: boolean) => request<FirstMeetingQuestion>('PUT', `/first-meeting-questions/${id}`, firstMeetingRetireInput({ retired })),
}
