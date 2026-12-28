import type { Case, CaseCoverChoices, CaseInput, WarrantyItem, WarrantyItemInput, SearchResults, DesignStageStepKey, InvoiceInfoInput, Measurement, MeasurementInput, StudioFeedback } from './types.ts'
import { request } from './request.ts'
import { invoiceInfoInput, caseInput } from './inputs.ts'
import { warrantyItemInput, measurementInput, measurementOpeningInput, constructionFinishedInput, noVisitNeededInput, designStageSkipInput, caseCoverInput } from './pageInputs.ts'

export const casesApi = {
  holidayCoverage: () => request<{ throughYear: number }>('GET', '/holiday-coverage'),
  search: (query: string) => request<SearchResults>('GET', `/search?q=${encodeURIComponent(query)}`),
  createCase: (input: CaseInput) => request<Case>('POST', '/cases', caseInput(input)),
  updateCase: (id: number, input: CaseInput, finishChangeReason = '') =>
    request<Case>('PUT', `/cases/${id}`, { ...caseInput(input), finishChangeReason }),
  setCaseInvoiceInfo: (id: number, input: InvoiceInfoInput) => request<Case>('PUT', `/cases/${id}/invoice-info`, invoiceInfoInput(input)),
  setConstructionFinished: (id: number, finished: boolean) => request<Case>('PUT', `/cases/${id}/construction-finished`, constructionFinishedInput({ finished })),
  setNoVisitNeeded: (id: number, trade: string) => request<Case>('POST', `/cases/${id}/no-visit-needed`, noVisitNeededInput({ trade })),
  setDesignStageSkipped: (id: number, step: DesignStageStepKey, skipped: boolean) =>
    request<Case>('PUT', `/cases/${id}/design-stage/skipped`, designStageSkipInput({ step, skipped })),
  coverChoices: (id: number) => request<CaseCoverChoices>('GET', `/cases/${id}/cover`),
  setCover: (id: number, photoId: number | null) => request<Case>('PUT', `/cases/${id}/cover`, caseCoverInput({ photoId })),
  archiveCase: (id: number) => request<Case>('POST', `/cases/${id}/archive`),
  unarchiveCase: (id: number) => request<Case>('POST', `/cases/${id}/unarchive`),
  deleteCase: (id: number) => request<void>('DELETE', `/cases/${id}`),
  listWarrantyItems: (caseId: number) => request<WarrantyItem[]>('GET', `/cases/${caseId}/warranty-items`),
  replaceWarrantyItems: (caseId: number, items: WarrantyItemInput[]) =>
    request<WarrantyItem[]>('PUT', `/cases/${caseId}/warranty-items`, { items: items.map(warrantyItemInput) }),
  replaceMeasurements: (caseId: number, items: MeasurementInput[]) =>
    request<Measurement[]>('PUT', `/cases/${caseId}/measurements`, { items: items.map((item) => measurementInput({ ...item, openings: item.openings?.map(measurementOpeningInput) })) }),
  listFeedback: () => request<StudioFeedback[]>('GET', '/feedback'),
  getPeerLink: (caseId: number) => request<{ token: string }>('GET', `/cases/${caseId}/peer-link`),
  createPeerLink: (caseId: number) => request<{ token: string }>('POST', `/cases/${caseId}/peer-link`),
  renewPeerLink: (caseId: number) => request<{ token: string }>('POST', `/cases/${caseId}/peer-link/renew`),
  revokePeerLink: (caseId: number) => request<{ token: string }>('DELETE', `/cases/${caseId}/peer-link`),
  recordShareLinkSent: (token: string) => request<void>('POST', `/share-links/${encodeURIComponent(token)}/sent`),
}
