import { request } from './request.ts'
import type { Estimate, EstimateInput, EstimateSuggestion } from './types.ts'
import { estimateInput } from './pageInputs.ts'

export const estimatesApi = {
  start: (caseId: number) => request<Estimate>('POST', `/cases/${caseId}/estimates`),
  suggest: (caseId: number, basis: Pick<EstimateInput, 'areaMilli' | 'houseType' | 'level'>) =>
    request<EstimateSuggestion>('GET', `/cases/${caseId}/estimate-suggestion?areaMilli=${basis.areaMilli}&houseType=${basis.houseType}&level=${basis.level}`),
  update: (id: number, input: EstimateInput) => request<Estimate>('PUT', `/estimates/${id}`, estimateInput(input)),
  remove: (id: number) => request<void>('DELETE', `/estimates/${id}`),
  send: (id: number) => request<Estimate>('POST', `/estimates/${id}/send`),
  withdraw: (id: number) => request<Estimate>('POST', `/estimates/${id}/withdraw`),
}
