import { neighborNoticeGivenInput, neighborNoticeInput } from './pageInputs.ts'
import { request } from './request.ts'
import type { NeighborNotice, NeighborNoticeInput } from './types.ts'

export const neighborNoticeApi = {
  get: (caseId: number) => request<NeighborNotice>('GET', `/cases/${caseId}/neighbor-notice`),
  choose: (caseId: number, input: NeighborNoticeInput) => request<NeighborNotice>('PUT', `/cases/${caseId}/neighbor-notice`, neighborNoticeInput(input)),
  given: (caseId: number, key: string, kept = false) => request<NeighborNotice>('POST', `/cases/${caseId}/neighbor-notice/given`, neighborNoticeGivenInput({ key, kept })),
}
