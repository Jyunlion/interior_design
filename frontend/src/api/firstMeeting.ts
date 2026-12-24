import { request } from './client.ts'
import { firstMeetingAnswerInput, firstMeetingApplyInput, firstMeetingQuestionInput, firstMeetingRetireInput } from './inputs.ts'
import type { FirstMeeting, FirstMeetingAnswer, FirstMeetingApplyInput, FirstMeetingQuestion } from './types.ts'

export const firstMeetingApi = {
  get: (caseId: number) => request<FirstMeeting>('GET', `/cases/${caseId}/first-meeting`),
  save: (caseId: number, answer: FirstMeetingAnswer) => request<FirstMeetingAnswer>('PUT', `/cases/${caseId}/first-meeting/answers`, firstMeetingAnswerInput(answer)),
  apply: (caseId: number, input: FirstMeetingApplyInput) => request<FirstMeeting>('POST', `/cases/${caseId}/first-meeting/apply`, firstMeetingApplyInput(input)),
  addQuestion: (text: string) => request<FirstMeetingQuestion>('POST', '/first-meeting-questions', firstMeetingQuestionInput({ text })),
  retireQuestion: (id: number, retired: boolean) => request<FirstMeetingQuestion>('PUT', `/first-meeting-questions/${id}`, firstMeetingRetireInput({ retired })),
}
