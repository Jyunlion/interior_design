import type { CrewDoneInput, CrewRescheduleInput, CrewStatementShare, CrewScheduleShare, ShareView, CrewInsuranceInput, CrewScheduleLaborInput, CrewReworkDoneInput, CrewRequestInput, CrewIssueInput, CrewClaimInput, PunchFixInput, CrewLeftoverInput, CrewStatementReplyInput, CrewPayAckInput, CrewLaborReportInput, CrewPriceReplyInput, CrewWorkOrderObjectionInput, TakeOverInput, LeaveInput } from './types.ts'
import { inOrder } from './inOrder.ts'
import { postOnce, request } from './request.ts'
import { crewInsuranceInput } from './inputs.ts'
import { crewDoneInput, crewRescheduleInput, crewLeftoverInput, crewStatementReplyInput, punchFixInput, crewRequestInput, crewClaimInput, crewPayAckInput, crewLaborReportInput, crewScheduleLaborInput, crewReworkDoneInput, crewIssueInput, crewChangesSeenInput, crewPriceReplyInput, crewWorkOrderObjectionInput, workOrderConfirmInput, takeOverInput, leaveInput } from './shareInputs.ts'

function act(token: string, path: string, body?: unknown): Promise<ShareView> {
  return inOrder(token, () => request<ShareView>('POST', `/share/${encodeURIComponent(token)}/${path}`, body))
}

function actOnce(key: string, token: string, path: string, body: unknown): Promise<ShareView> {
  return inOrder(token, () => postOnce<ShareView>(key, `/share/${encodeURIComponent(token)}/${path}`, body))
}

export const crewShareApi = {
  confirmCrewChanges: (token: string, seen: string) => act(token, 'changes-seen', crewChangesSeenInput({ seen })),
  uploadCrewPhoto: (token: string, file: File) => {
    const form = new FormData()
    form.append('photo', file)
    return request<{ id: number }>('POST', `/share/${encodeURIComponent(token)}/crew-photos`, form)
  },
  uploadCrewHandoffPhoto: (token: string, file: File) => {
    const form = new FormData()
    form.append('photo', file)
    return request<{ id: number }>('POST', `/share/${encodeURIComponent(token)}/crew-photos?for=handoff`, form)
  },
  uploadPunchFixPhoto: (token: string, itemId: number, file: File) => {
    const form = new FormData()
    form.append('photo', file)
    return request<{ id: number }>('POST', `/share/${encodeURIComponent(token)}/punch-items/${itemId}/photos`, form)
  },
  reportPunchFix: (token: string, itemId: number, input: PunchFixInput) =>
    act(token, `punch-items/${itemId}/fix`, punchFixInput(input)),
  uploadCrewRequestPhoto: (token: string, file: File) => {
    const form = new FormData()
    form.append('photo', file)
    return request<{ id: number }>('POST', `/share/${encodeURIComponent(token)}/crew-request-photos`, form)
  },
  submitCrewRequest: (token: string, input: CrewRequestInput, key: string) =>
    actOnce(key, token, 'crew-requests', crewRequestInput(input)),
  uploadCrewIssuePhoto: (token: string, file: File) => {
    const form = new FormData()
    form.append('photo', file)
    return request<{ id: number }>('POST', `/share/${encodeURIComponent(token)}/crew-issue-photos`, form)
  },
  uploadCrewPhotoItemPhoto: (token: string, itemId: number, file: File) => {
    const form = new FormData()
    form.append('photo', file)
    return request<{ id: number }>('POST', `/share/${encodeURIComponent(token)}/photo-items/${itemId}/photos`, form)
  },
  removeCrewDonePhoto: (token: string, photoId: number) => act(token, `done-photos/${photoId}/remove`),
  removeCrewPhotoItemPhoto: (token: string, itemId: number, photoId: number) =>
    request<void>('POST', `/share/${encodeURIComponent(token)}/photo-items/${itemId}/photos/${photoId}/remove`),
  submitCrewIssue: (token: string, input: CrewIssueInput, key: string) =>
    actOnce(key, token, 'crew-issues', crewIssueInput(input)),
  takeOverSite: (token: string, input: TakeOverInput) => act(token, 'take-over', takeOverInput(input)),
  arrive: (token: string) => act(token, 'arrived'),
  leaveSite: (token: string, input: LeaveInput) => act(token, 'leave', leaveInput(input)),
  withdrawCrewIssue: (token: string, id: number) =>
    act(token, `crew-issues/${id}/withdraw`),
  uploadCrewClaimPhoto: (token: string, file: File) => {
    const form = new FormData()
    form.append('photo', file)
    return request<{ id: number }>('POST', `/share/${encodeURIComponent(token)}/crew-claim-photos`, form)
  },
  submitCrewClaim: (token: string, input: CrewClaimInput, key: string) =>
    actOnce(key, token, 'crew-claims', crewClaimInput(input)),
  withdrawCrewClaim: (token: string, id: number) =>
    act(token, `crew-claims/${id}/withdraw`),
  reportCrewDone: (token: string, input: CrewDoneInput) =>
    act(token, 'done', crewDoneInput(input)),
  reportCrewLeftoverDone: (token: string, input: CrewLeftoverInput) =>
    act(token, 'leftover-done', crewLeftoverInput(input)),
  reportCrewReworkDone: (token: string, input: CrewReworkDoneInput) =>
    act(token, 'rework-done', crewReworkDoneInput(input)),
  acknowledgeCrewPay: (token: string, input: CrewPayAckInput) =>
    act(token, 'pay-ack', crewPayAckInput(input)),
  reportCrewLaborDay: (token: string, input: CrewLaborReportInput) =>
    act(token, 'labor-days', crewLaborReportInput(input)),
  requestCrewReschedule: (token: string, input: CrewRescheduleInput) =>
    act(token, 'reschedule', crewRescheduleInput(input)),
  confirmCrewScheduleVisit: (token: string, visitId: number, name: string, seen: string[] = []) =>
    request<CrewScheduleShare>('POST', `/share/${encodeURIComponent(token)}/visits/${visitId}/confirm`, { name, seen }),
  reportCrewScheduleLabor: (token: string, visitId: number, input: CrewScheduleLaborInput) =>
    request<CrewScheduleShare>('POST', `/share/${encodeURIComponent(token)}/visits/${visitId}/labor`, crewScheduleLaborInput(input)),
  leaveScheduledSite: (token: string, visitId: number, input: LeaveInput) =>
    request<CrewScheduleShare>('POST', `/share/${encodeURIComponent(token)}/visits/${visitId}/leave`, leaveInput(input)),
  setCrewScheduleInsurance: (token: string, input: CrewInsuranceInput) =>
    request<CrewScheduleShare>('POST', `/share/${encodeURIComponent(token)}/insurance`, crewInsuranceInput(input)),
  replyCrewStatement: (token: string, input: CrewStatementReplyInput) =>
    request<CrewStatementShare>('POST', `/share/${encodeURIComponent(token)}/statement-reply`, crewStatementReplyInput(input)),
  replyCrewPrice: (token: string, input: CrewPriceReplyInput) => act(token, 'crew-price', crewPriceReplyInput(input)),
  confirmWorkOrder: (token: string, id: number, name: string) => act(token, `work-orders/${id}/confirm`, workOrderConfirmInput({ name })),
  objectToWorkOrder: (token: string, id: number, input: CrewWorkOrderObjectionInput) => act(token, `work-orders/${id}/object`, crewWorkOrderObjectionInput(input)),
}
