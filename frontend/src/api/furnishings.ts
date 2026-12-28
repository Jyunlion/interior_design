import { furnishingInput, furnishingRefInput, furnishingsAddInput } from './pageInputs.ts'
import { request } from './request.ts'
import type { CaseFurnishings, FurnishingInput, FurnishingRef, FurnishingsAddInput } from './types.ts'

export const furnishingsApi = {
  get: (caseId: number) => request<CaseFurnishings>('GET', `/cases/${caseId}/furnishings`),
  add: (caseId: number, input: FurnishingsAddInput) => request<CaseFurnishings>('POST', `/cases/${caseId}/furnishings`, furnishingsAddInput(input)),
  change: (caseId: number, input: FurnishingInput) => request<CaseFurnishings>('PUT', `/cases/${caseId}/furnishings`, furnishingInput(input)),
  drop: (caseId: number, input: FurnishingRef) => request<CaseFurnishings>('POST', `/cases/${caseId}/furnishings/drop`, furnishingRefInput(input)),
  dateClientItems: (caseId: number) => request<CaseFurnishings>('POST', `/cases/${caseId}/furnishings/due`),
}
