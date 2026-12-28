import { scheduleDraftInput } from './pageInputs.ts'
import type { ScheduleDraft, ScheduleDraftInput, ScheduleDraftResult } from './types.ts'
import { request } from './request.ts'

const pathOf = (caseId: number) => `/cases/${caseId}/schedule-draft`

export const scheduleDraftApi = {
  propose: (caseId: number) => request<ScheduleDraft>('GET', pathOf(caseId)),
  create: (caseId: number, input: ScheduleDraftInput) => request<ScheduleDraftResult>('POST', pathOf(caseId), scheduleDraftInput(input)),
  remove: (caseId: number, key: string) => request<void>('DELETE', `${pathOf(caseId)}/${key}`),
}
