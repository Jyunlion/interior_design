import type { PunchItem, PunchItemInput, RepairRequest, PunchDispatch, HandoverItem, HandoverItemInput, BeforeAfterPair, BeforeAfterPairInput, SelectionsReminder } from './types.ts'
import { request } from './request.ts'
import { punchItemInput, punchDispatchInput, beforeAfterPairInput, beforeAfterOrderInput, handoverItemInput } from './pageInputs.ts'

export const punchApi = {
  setRepairHandled: (id: number, handled: boolean) => request<RepairRequest>('POST', `/repairs/${id}/${handled ? 'handled' : 'reopen'}`),
  createPunchItem: (caseId: number, input: PunchItemInput) =>
    request<PunchItem>('POST', `/cases/${caseId}/punch-items`, punchItemInput(input)),
  updatePunchItem: (id: number, input: PunchItemInput) => request<PunchItem>('PUT', `/punch-items/${id}`, punchItemInput(input)),
  setPunchItemFixed: (id: number, fixed: boolean) =>
    request<PunchItem>('POST', `/punch-items/${id}/${fixed ? 'fixed' : 'reopen'}`),
  deletePunchItem: (id: number) => request<void>('DELETE', `/punch-items/${id}`),
  dispatchPunchTrade: (caseId: number, trade: string) =>
    request<PunchDispatch>('POST', `/cases/${caseId}/punch-dispatch`, punchDispatchInput({ trade })),
  createBeforeAfter: (caseId: number, input: BeforeAfterPairInput) =>
    request<BeforeAfterPair>('POST', `/cases/${caseId}/before-after`, beforeAfterPairInput(input)),
  updateBeforeAfter: (id: number, input: BeforeAfterPairInput) => request<BeforeAfterPair>('PUT', `/before-after/${id}`, beforeAfterPairInput(input)),
  deleteBeforeAfter: (id: number) => request<void>('DELETE', `/before-after/${id}`),
  reorderBeforeAfter: (caseId: number, pairIds: number[]) =>
    request<BeforeAfterPair[]>('PUT', `/cases/${caseId}/before-after/order`, beforeAfterOrderInput({ pairIds })),
  recordFeedbackReminder: (caseId: number) => request<SelectionsReminder>('POST', `/cases/${caseId}/feedback-reminded`),
  createHandoverItem: (caseId: number, input: HandoverItemInput) =>
    request<HandoverItem>('POST', `/cases/${caseId}/handover-items`, handoverItemInput(input)),
  updateHandoverItem: (id: number, input: HandoverItemInput) => request<HandoverItem>('PUT', `/handover-items/${id}`, handoverItemInput(input)),
  deleteHandoverItem: (id: number) => request<void>('DELETE', `/handover-items/${id}`),
  handoverLink: (caseId: number) => request<{ token: string }>('POST', `/cases/${caseId}/handover-link`),
}
