import type { DoorList, AirconList, BackupStatus, Activity, Case, ChangeOrder, SettlementRecord, CaseDocument, MeetingNote, DesignAgreement, Proposal, Quote, Payable, Todo, CaseClientTodo, Studio } from './types.ts'
import { request, sessionApi } from './request.ts'
import type { LightList } from './types.ts'
import type { CabinetList, NeedList, OutletList } from './types.ts'
import type { AwayPeriod, StopNotice } from './types.ts'
import type { ScheduledCrew } from './types.ts'
import type { TaskSnooze, TaskSnoozeClearInput, TaskSnoozeInput } from './types.ts'
import type { OpenOverpayments } from './types.ts'
import { taskSnoozeClearInput, taskSnoozeInput } from './inputs.ts'
import type { LeadBoard } from './types.ts'
import type { Appointment } from './types.ts'
import { validUntilInput } from './inputs.ts'
import type { SelectionsReminder } from './types.ts'

export const api = {
  ...sessionApi,

  listActivity: () => request<Activity[]>('GET', '/activity'),
  backupStatus: () => request<BackupStatus>('GET', '/backup-status'),
  getStudio: () => request<Studio>('GET', '/studio'),
  listCases: (archived = false) => request<Case[]>('GET', archived ? '/cases?archived=true' : '/cases'),

  listQuotes: (caseId: number) => request<Quote[]>('GET', `/cases/${caseId}/quotes`),
  setQuoteValidUntil: (id: number, validUntil: string) =>
    request<Quote>('PUT', `/quotes/${id}/valid-until`, validUntilInput({ validUntil })),
  recordQuoteReminder: (id: number) => request<Quote>('POST', `/quotes/${id}/reminded`),

  recordChangeOrderReminder: (id: number) => request<ChangeOrder>('POST', `/change-orders/${id}/reminded`),

  listStopNotices: () => request<StopNotice[]>('GET', '/stop-notices'),
  listAwayPeriods: () => request<AwayPeriod[]>('GET', '/away-periods'),

  recordAcceptanceReminder: (caseId: number) => request<SelectionsReminder>('POST', `/cases/${caseId}/acceptance-reminded`),
  recordMeetingReminder: (id: number) => request<MeetingNote>('POST', `/meetings/${id}/reminded`),
  recordProposalReminder: (id: number) => request<Proposal>('POST', `/proposals/${id}/reminded`),
  listDesignAgreements: (caseId: number) => request<DesignAgreement[]>('GET', `/cases/${caseId}/design-agreements`),
  setDesignAgreementValidUntil: (id: number, validUntil: string) =>
    request<DesignAgreement>('PUT', `/design-agreements/${id}/valid-until`, validUntilInput({ validUntil })),
  recordDesignAgreementReminder: (id: number) => request<DesignAgreement>('POST', `/design-agreements/${id}/reminded`),
  recordDocumentApprovalReminder: (id: number) => request<CaseDocument>('POST', `/documents/${id}/approval/reminded`),
  listDuePayables: () => request<Payable[]>('GET', '/payables/due'),
  listOpenOverpayments: () => request<OpenOverpayments>('GET', '/overpayments'),
  recordSelectionsReminder: (caseId: number) => request<SelectionsReminder>('POST', `/cases/${caseId}/selections-reminded`),
  listSchedule: (from: string, to: string) =>
    request<ScheduledCrew[]>('GET', `/schedule?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`),
  listTaskSnoozes: () => request<TaskSnooze[]>('GET', '/task-snoozes'),
  snoozeTask: (input: TaskSnoozeInput) => request<void>('PUT', '/task-snoozes', taskSnoozeInput(input)),
  clearTaskSnooze: (input: TaskSnoozeClearInput) => request<void>('POST', '/task-snoozes/clear', taskSnoozeClearInput(input)),
  listDueTodos: () => request<Todo[]>('GET', '/todos/due'),
  listAppointments: (from: string, to: string) =>
    request<Appointment[]>('GET', `/appointments?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`),
  recordHandoverReminder: (caseId: number) => request<SelectionsReminder>('POST', `/cases/${caseId}/handover-reminded`),
  clientTodos: (caseId: number) => request<CaseClientTodo[]>('GET', `/cases/${caseId}/client-todos`),
  recordSettlementReminder: (id: number) => request<SettlementRecord>('POST', `/settlements/${id}/reminded`),
  recordNeedsReminder: (caseId: number) => request<NeedList>('POST', `/cases/${caseId}/needs/reminded`),
  recordOutletsReminder: (caseId: number) => request<OutletList>('POST', `/cases/${caseId}/outlets/reminded`),
  recordCabinetsReminder: (caseId: number) => request<CabinetList>('POST', `/cases/${caseId}/cabinets/reminded`),
  recordLightsReminder: (caseId: number) => request<LightList>('POST', `/cases/${caseId}/lights/reminded`),
  recordDoorsReminder: (caseId: number) => request<DoorList>('POST', `/cases/${caseId}/doors/reminded`),
  recordAirconsReminder: (caseId: number) => request<AirconList>('POST', `/cases/${caseId}/aircons/reminded`),
  leadBoard: () => request<LeadBoard>('GET', '/leads'),
  recordSizesAsked: (caseId: number) => request<{ lastRemindedAt: string | null; remindCount: number }>('POST', `/cases/${caseId}/client-items/sizes-asked`),
}
