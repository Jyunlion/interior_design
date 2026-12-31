import type { AppointmentWish, ConfirmedCrewDone, CrewDates, CrewAssignment, CrewAssignmentInput, StopNotice, StopNoticeInput, StopNoticeSentInput, CrewHandoffHiddenInput, CrewDoneConfirmInput, CrewReworkInput, CrewExtraInPay, CrewIssue, CrewPhotoItem, CrewUnfinishedResolveInput, CrewAgreedPaySaved, Appointment, AppointmentInput, DayReminders, CrewLaborDayInput, ScheduleSite } from './types.ts'
import { request } from './request.ts'
import { crewAssignmentInput, crewDatesInput } from './inputs.ts'
import { appointmentWishInput, crewUnfinishedResolveInput, appointmentInput, crewAgreedPayInput, crewLaborDayInput, stopNoticeInput, stopNoticeSentInput, crewHandoffHiddenInput, crewDoneConfirmInput, crewReworkInput, crewIssueReplyInput, crewPhotoItemPhotosInput, crewPhotoItemWaivedInput, crewFixInput } from './pageInputs.ts'

export const visitsApi = {
  addPhotoItemPhotos: (itemId: number, photoIds: number[]) => request<CrewPhotoItem>('POST', `/photo-items/${itemId}/photos`, crewPhotoItemPhotosInput({ photoIds })),
  removePhotoItemPhoto: (itemId: number, photoId: number) => request<CrewPhotoItem>('DELETE', `/photo-items/${itemId}/photos/${photoId}`),
  askCrewForPhotosAgain: (assignmentId: number) => request<CrewAssignment>('POST', `/schedule/${assignmentId}/photos-needed`),
  setPhotoItemWaived: (itemId: number, waived: boolean) => request<CrewPhotoItem>('PUT', `/photo-items/${itemId}/waived`, crewPhotoItemWaivedInput({ waived })),
  createStopNotice: (input: StopNoticeInput) => request<StopNotice>('POST', '/stop-notices', stopNoticeInput(input)),
  updateStopNotice: (id: number, input: StopNoticeInput) => request<StopNotice>('PUT', `/stop-notices/${id}`, stopNoticeInput(input)),
  deleteStopNotice: (id: number) => request<void>('DELETE', `/stop-notices/${id}`),
  recordAppointmentSent: (id: number) => request<Appointment>('POST', `/appointments/${id}/sent`),
  takeBackAppointmentSent: (id: number) => request<Appointment>('DELETE', `/appointments/${id}/sent`),
  recordStopNoticeSent: (id: number, input: StopNoticeSentInput) => request<StopNotice>('POST', `/stop-notices/${id}/sent`, stopNoticeSentInput(input)),
  replyCrewIssue: (id: number, reply: string) => request<CrewIssue>('POST', `/crew-issues/${id}/reply`, crewIssueReplyInput({ reply })),
  convertCrewIssueToTodo: (id: number) => request<CrewIssue>('POST', `/crew-issues/${id}/todo`),
  convertCrewIssueToChangeOrder: (id: number) => request<CrewIssue>('POST', `/crew-issues/${id}/change-order`),
  declineCrewIssueExtra: (id: number) => request<CrewIssue>('POST', `/crew-issues/${id}/decline-extra`),
  dismissCrewIssue: (id: number) => request<CrewIssue>('POST', `/crew-issues/${id}/dismiss`),
  dismissCrewIssueResult: (id: number) => request<CrewIssue>('POST', `/crew-issues/${id}/dismiss-result`),
  askForCrewFix: (id: number, assignmentId: number) => request<CrewIssue>('POST', `/crew-issues/${id}/fix`, crewFixInput({ assignmentId })),
  recordCrewFixSent: (id: number) => request<CrewIssue>('POST', `/crew-issues/${id}/fix/sent`),
  settleCrewFix: (id: number) => request<CrewIssue>('POST', `/crew-issues/${id}/fix/done`),
  cancelCrewFix: (id: number) => request<CrewIssue>('POST', `/crew-issues/${id}/fix/cancel`),
  recordCrewIssueLineSent: (id: number) => request<CrewIssue>('POST', `/crew-issues/${id}/line-sent`),
  listScheduleSites: (from: string, to: string) =>
    request<ScheduleSite[]>('GET', `/schedule/sites?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`),
  createCrewAssignment: (caseId: number, input: CrewAssignmentInput) =>
    request<CrewAssignment>('POST', `/cases/${caseId}/schedule`, crewAssignmentInput(input)),
  updateCrewAssignment: (id: number, input: CrewAssignmentInput) => request<CrewAgreedPaySaved>('PUT', `/schedule/${id}`, crewAssignmentInput(input)),
  setCrewAgreedPay: (id: number, agreedPay: number | null, dayRate?: number, extras: CrewExtraInPay[] = []) =>
    request<CrewAgreedPaySaved>('PUT', `/schedule/${id}/agreed-pay`, crewAgreedPayInput(dayRate ? { agreedPay: null, dayRate } : { agreedPay, ...(extras.length > 0 && { extras }) })),
  deleteCrewAssignment: (id: number) => request<void>('DELETE', `/schedule/${id}`),
  setCrewLaborDay: (id: number, workOn: string, input: CrewLaborDayInput) =>
    request<CrewAssignment>('PUT', `/schedule/${id}/labor-days/${workOn}`, crewLaborDayInput(input)),
  deleteCrewLaborDay: (id: number, workOn: string) => request<CrewAssignment>('DELETE', `/schedule/${id}/labor-days/${workOn}`),
  resolveCrewReschedule: (id: number, accept: boolean, seen: CrewDates) =>
    request<CrewAssignment>('POST', `/schedule/${id}/reschedule/${accept ? 'accept' : 'dismiss'}`, crewDatesInput(seen)),
  resolveCrewUnfinished: (id: number, input: CrewUnfinishedResolveInput) =>
    request<CrewAssignment>('POST', `/schedule/${id}/unfinished/resolve`, crewUnfinishedResolveInput(input)),
  setCrewHandoffHidden: (id: number, input: CrewHandoffHiddenInput) =>
    request<CrewAssignment>('PUT', `/schedule/${id}/handoff-hidden`, crewHandoffHiddenInput(input)),
  setCrewDoneConfirmed: (id: number, input: CrewDoneConfirmInput) =>
    request<ConfirmedCrewDone>('PUT', `/schedule/${id}/done-confirmed`, crewDoneConfirmInput(input)),
  skipCrewPay: (id: number) => request<CrewAssignment>('POST', `/schedule/${id}/pay-skipped`),
  requestCrewRework: (id: number, input: CrewReworkInput) => request<CrewAssignment>('POST', `/schedule/${id}/rework`, crewReworkInput(input)),
  createAppointment: (caseId: number, input: AppointmentInput) =>
    request<Appointment>('POST', `/cases/${caseId}/appointments`, appointmentInput(input)),
  updateAppointment: (id: number, input: AppointmentInput) => request<Appointment>('PUT', `/appointments/${id}`, appointmentInput(input)),
  deleteAppointment: (id: number) => request<void>('DELETE', `/appointments/${id}`),
  resolveAppointmentReschedule: (id: number, accept: boolean, seen: AppointmentWish) =>
    request<Appointment>('POST', `/appointments/${id}/reschedule/${accept ? 'accept' : 'dismiss'}`, appointmentWishInput(seen)),
  dayReminders: (day: string) => request<DayReminders>('GET', `/day-reminders?day=${encodeURIComponent(day)}`),
}
