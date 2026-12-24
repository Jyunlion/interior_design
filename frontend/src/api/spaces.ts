import { request } from './client.ts'
import type { CaseSpaces } from './types.ts'

export const spacesApi = {
  get: (caseId: number) => request<CaseSpaces>('GET', `/cases/${caseId}/spaces`),
}
