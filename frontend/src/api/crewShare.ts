import type { CrewDoneInput, CrewRescheduleInput, CrewStatementShare, CrewScheduleShare, ShareView, CrewInsuranceInput, CrewScheduleLaborInput, CrewReworkDoneInput, CrewRequestInput, CrewIssueInput, CrewClaimInput, PunchFixInput, CrewLeftoverInput, CrewStatementReplyInput, CrewPayAckInput, CrewLaborReportInput, CrewPriceReplyInput, CrewWorkOrderObjectionInput, TakeOverInput, LeaveInput } from './types.ts'
import { request } from './request.ts'
import { crewInsuranceInput } from './inputs.ts'
import { crewDoneInput, crewRescheduleInput, crewLeftoverInput, crewStatementReplyInput, punchFixInput, crewRequestInput, crewClaimInput, crewPayAckInput, crewLaborReportInput, crewScheduleLaborInput, crewReworkDoneInput, crewIssueInput, crewChangesSeenInput, crewPriceReplyInput, crewWorkOrderObjectionInput, workOrderConfirmInput, takeOverInput, leaveInput } from './shareInputs.ts'

export const crewShareApi = {
  confirmCrewChanges: (token: string, seen: string) => request<ShareView>('POST', `/share/${encodeURIComponent(token)}/changes-seen`, crewChangesSeenInput({ seen })),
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
    request<ShareView>('POST', `/share/${encodeURIComponent(token)}/punch-items/${itemId}/fix`, punchFixInput(input)),
  uploadCrewRequestPhoto: (token: string, file: File) => {
    const form = new FormData()
    form.append('photo', file)
    return request<{ id: number }>('POST', `/share/${encodeURIComponent(token)}/crew-request-photos`, form)
  },
  submitCrewRequest: (token: string, input: CrewRequestInput) =>
    request<ShareView>('POST', `/share/${encodeURIComponent(token)}/crew-requests`, crewRequestInput(input)),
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
  removeCrewDonePhoto: (token: string, photoId: number) => request<ShareView>('POST', `/share/${token}/done-photos/${photoId}/remove`),
  removeCrewPhotoItemPhoto: (token: string, itemId: number, photoId: number) =>
    request<void>('POST', `/share/${encodeURIComponent(token)}/photo-items/${itemId}/photos/${photoId}/remove`),
  submitCrewIssue: (token: string, input: CrewIssueInput) =>
    request<ShareView>('POST', `/share/${encodeURIComponent(token)}/crew-issues`, crewIssueInput(input)),
  takeOverSite: (token: string, input: TakeOverInput) => request<ShareView>('POST', `/share/${encodeURIComponent(token)}/take-over`, takeOverInput(input)),
  arrive: (token: string) => request<ShareView>('POST', `/share/${encodeURIComponent(token)}/arrived`),
  leaveSite: (token: string, input: LeaveInput) => request<ShareView>('POST', `/share/${encodeURIComponent(token)}/leave`, leaveInput(input)),
  withdrawCrewIssue: (token: string, id: number) =>
    request<ShareView>('POST', `/share/${encodeURIComponent(token)}/crew-issues/${id}/withdraw`),
  uploadCrewClaimPhoto: (token: string, file: File) => {
    const form = new FormData()
    form.append('photo', file)
    return request<{ id: number }>('POST', `/share/${encodeURIComponent(token)}/crew-claim-photos`, form)
  },
  submitCrewClaim: (token: string, input: CrewClaimInput) =>
    request<ShareView>('POST', `/share/${encodeURIComponent(token)}/crew-claims`, crewClaimInput(input)),
  withdrawCrewClaim: (token: string, id: number) =>
    request<ShareView>('POST', `/share/${encodeURIComponent(token)}/crew-claims/${id}/withdraw`),
  reportCrewDone: (token: string, input: CrewDoneInput) =>
    request<ShareView>('POST', `/share/${encodeURIComponent(token)}/done`, crewDoneInput(input)),
  reportCrewLeftoverDone: (token: string, input: CrewLeftoverInput) =>
    request<ShareView>('POST', `/share/${encodeURIComponent(token)}/leftover-done`, crewLeftoverInput(input)),
  reportCrewReworkDone: (token: string, input: CrewReworkDoneInput) =>
    request<ShareView>('POST', `/share/${encodeURIComponent(token)}/rework-done`, crewReworkDoneInput(input)),
  acknowledgeCrewPay: (token: string, input: CrewPayAckInput) =>
    request<ShareView>('POST', `/share/${encodeURIComponent(token)}/pay-ack`, crewPayAckInput(input)),
  reportCrewLaborDay: (token: string, input: CrewLaborReportInput) =>
    request<ShareView>('POST', `/share/${encodeURIComponent(token)}/labor-days`, crewLaborReportInput(input)),
  requestCrewReschedule: (token: string, input: CrewRescheduleInput) =>
    request<ShareView>('POST', `/share/${encodeURIComponent(token)}/reschedule`, crewRescheduleInput(input)),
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
  replyCrewPrice: (token: string, input: CrewPriceReplyInput) => request<ShareView>('POST', `/share/${encodeURIComponent(token)}/crew-price`, crewPriceReplyInput(input)),
  confirmWorkOrder: (token: string, id: number, name: string) => request<ShareView>('POST', `/share/${encodeURIComponent(token)}/work-orders/${id}/confirm`, workOrderConfirmInput({ name })),
  objectToWorkOrder: (token: string, id: number, input: CrewWorkOrderObjectionInput) => request<ShareView>('POST', `/share/${encodeURIComponent(token)}/work-orders/${id}/object`, crewWorkOrderObjectionInput(input)),
}
