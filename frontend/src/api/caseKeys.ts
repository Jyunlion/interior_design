import { caseKeyDetails, caseKeyInput, keyMoveInput } from './pageInputs.ts'
import { request } from './request.ts'
import type { CaseKey, CaseKeyDetails, CaseKeyInput, KeyMoveInput } from './types.ts'

export const caseKeysApi = {
  add: (caseId: number, input: CaseKeyInput) => request<CaseKey[]>('POST', `/cases/${caseId}/keys`, caseKeyInput(input)),
  update: (id: number, input: CaseKeyDetails) => request<CaseKey[]>('PUT', `/keys/${id}`, caseKeyDetails(input)),
  remove: (id: number) => request<CaseKey[]>('DELETE', `/keys/${id}`),
  move: (id: number, input: KeyMoveInput) => request<CaseKey[]>('POST', `/keys/${id}/moves`, keyMoveInput(input)),
  undo: (moveId: number) => request<CaseKey[]>('DELETE', `/key-moves/${moveId}`),
}
