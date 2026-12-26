import { cancelAcceptanceInput } from './inputs.ts'
import type { AcceptanceLink, AcceptanceRecord } from './types.ts'
import { request } from './request.ts'

export const acceptanceApi = {
  link: (caseId: number) => request<AcceptanceLink>('POST', `/cases/${caseId}/acceptance-link`),
  record: (caseId: number) => request<AcceptanceRecord>('GET', `/cases/${caseId}/acceptance`),
  cancel: (caseId: number, reason: string) => request<AcceptanceRecord>('POST', `/cases/${caseId}/acceptance/cancel`, cancelAcceptanceInput({ reason })),
}
