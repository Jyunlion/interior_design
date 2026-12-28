import type { CaseSpaces } from './types.ts'
import { request } from './request.ts'

export const spacesApi = {
  get: (caseId: number) => request<CaseSpaces>('GET', `/cases/${caseId}/spaces`),
}
