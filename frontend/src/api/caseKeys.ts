import { caseKeyDetails, caseKeyInput, keyHandoverIDs, keyHandoverInput, keyMoveInput } from './pageInputs.ts'
import { request } from './request.ts'
import type { CaseKey, CaseKeyDetails, CaseKeyInput, KeyHandoverInput, KeyMoveInput } from './types.ts'

export const caseKeysApi = {
  add: (caseId: number, input: CaseKeyInput) => request<CaseKey[]>('POST', `/cases/${caseId}/keys`, caseKeyInput(input)),
  update: (id: number, input: CaseKeyDetails) => request<CaseKey[]>('PUT', `/keys/${id}`, caseKeyDetails(input)),
  remove: (id: number) => request<CaseKey[]>('DELETE', `/keys/${id}`),
  move: (id: number, input: KeyMoveInput) => request<CaseKey[]>('POST', `/keys/${id}/moves`, keyMoveInput(input)),
  prepare: (caseId: number, input: KeyHandoverInput) => request<CaseKey[]>('POST', `/cases/${caseId}/key-handovers`, keyHandoverInput(input)),
  received: (caseId: number, ids: number[]) => request<CaseKey[]>('POST', `/cases/${caseId}/key-handovers/received`, keyHandoverIDs({ ids })),
  cancel: (caseId: number, ids: number[]) => request<CaseKey[]>('POST', `/cases/${caseId}/key-handovers/cancelled`, keyHandoverIDs({ ids })),
  undo: (moveId: number) => request<CaseKey[]>('DELETE', `/key-moves/${moveId}`),
}
