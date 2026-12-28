import { request } from './request.ts'
import type { DayWrapUp } from './types.ts'

export const wrapUpApi = {
  get: () => request<DayWrapUp>('GET', '/day-wrap-up'),
  checkSite: (caseId: number) => request<void>('PUT', `/cases/${caseId}/leave-check`),
  uncheckSite: (caseId: number) => request<void>('DELETE', `/cases/${caseId}/leave-check`),
}
