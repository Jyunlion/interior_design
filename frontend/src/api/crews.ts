import type { CrewLastPay, CrewBookEntry, CrewContact, CrewContactDetail, CrewContactInput, CrewImportResult, CrewInsuranceInput, CrewClaim, CrewClaimBatchRecordInput, CrewClaimRecordInput } from './types.ts'
import { request } from './request.ts'
import { crewInsuranceInput } from './inputs.ts'
import { crewContactInput, crewAliasInput, crewClaimRecordInput, crewClaimReturnInput, crewNameDismissalInput, crewClaimBatchRecordInput } from './pageInputs.ts'

export const crewsApi = {
  recordCrewClaim: (id: number, input: CrewClaimRecordInput) => request<CrewClaim>('POST', `/crew-claims/${id}/record`, crewClaimRecordInput(input)),
  recordCrewContactClaims: (contactId: number, input: CrewClaimBatchRecordInput) =>
    request<CrewClaim[]>('POST', `/crew-contacts/${contactId}/claims/record`, crewClaimBatchRecordInput(input)),
  returnCrewClaim: (id: number, reason: string) => request<CrewClaim>('POST', `/crew-claims/${id}/return`, crewClaimReturnInput({ reason })),
  crewLastPay: (caseId: number, crewName: string, trade: string) =>
    request<{ last: CrewLastPay | null }>('GET', `/cases/${caseId}/crew-last-pay?${new URLSearchParams({ crewName, trade })}`),
  getCrewBook: () => request<CrewBookEntry[]>('GET', '/crew-book'),
  getCrewContact: (id: number) => request<CrewContactDetail>('GET', `/crew-contacts/${id}`),
  setCrewInsurance: (id: number, input: CrewInsuranceInput) => request<CrewContact>('PUT', `/crew-contacts/${id}/insurance`, crewInsuranceInput(input)),
  createCrewContact: (input: CrewContactInput) => request<CrewContact>('POST', '/crew-contacts', crewContactInput(input)),
  updateCrewContact: (id: number, input: CrewContactInput) => request<CrewContact>('PUT', `/crew-contacts/${id}`, crewContactInput(input)),
  deleteCrewContact: (id: number) => request<void>('DELETE', `/crew-contacts/${id}`),
  importCrewContacts: () => request<CrewImportResult>('POST', '/crew-contacts/import'),
  addCrewAlias: (id: number, alias: string) => request<CrewContact>('POST', `/crew-contacts/${id}/aliases`, crewAliasInput({ alias })),
  dismissCrewName: (name: string) => request<void>('POST', '/crew-name-dismissals', crewNameDismissalInput({ name })),
  crewStatementLink: (id: number) => request<{ token: string }>('POST', `/crew-contacts/${id}/statement-link`),
  revokeCrewStatementLink: (id: number) => request<void>('DELETE', `/crew-contacts/${id}/statement-link`),
  crewScheduleLink: (id: number) => request<{ token: string }>('POST', `/crew-contacts/${id}/schedule-link`),
  revokeCrewScheduleLink: (id: number) => request<void>('DELETE', `/crew-contacts/${id}/schedule-link`),
}
