import { arrangementInput, moveInItemInput, moveInShownInput } from './pageInputs.ts'
import { request } from './request.ts'
import type { ArrangementInput, CaseMoveIn, MoveInItemInput } from './types.ts'

export const moveInApi = {
  show: (caseId: number, shown: boolean) => request<CaseMoveIn>('PUT', `/cases/${caseId}/move-in`, moveInShownInput({ shown })),
  told: (caseId: number) => request<CaseMoveIn>('POST', `/cases/${caseId}/move-in/told`),
  add: (caseId: number, input: MoveInItemInput) => request<CaseMoveIn>('POST', `/cases/${caseId}/move-in/items`, moveInItemInput(input)),
  change: (caseId: number, key: string, input: MoveInItemInput) => request<CaseMoveIn>('PUT', `/cases/${caseId}/move-in/items/${key}`, moveInItemInput(input)),
  drop: (caseId: number, key: string) => request<CaseMoveIn>('DELETE', `/cases/${caseId}/move-in/items/${key}`),
  addArrangement: (caseId: number, input: ArrangementInput) => request<CaseMoveIn>('POST', `/cases/${caseId}/move-in/arrangements`, arrangementInput(input)),
  changeArrangement: (caseId: number, key: string, input: ArrangementInput) => request<CaseMoveIn>('PUT', `/cases/${caseId}/move-in/arrangements/${key}`, arrangementInput(input)),
  dropArrangement: (caseId: number, key: string) => request<CaseMoveIn>('DELETE', `/cases/${caseId}/move-in/arrangements/${key}`),
}
