import { weeklyReportInput, weeklyReportReminderInput } from './pageInputs.ts'
import type { WeeklyReportInput, WeeklyReportReminderInput, WeeklyReports } from './types.ts'
import { request } from './request.ts'

export const weeklyReportsApi = {
  ofCase: (caseId: number) => request<WeeklyReports>('GET', `/cases/${caseId}/weekly-reports`),
  send: (caseId: number, input: WeeklyReportInput) => request<WeeklyReports & { token: string }>('POST', `/cases/${caseId}/weekly-reports`, weeklyReportInput(input)),
  withdraw: (id: number) => request<WeeklyReports>('DELETE', `/weekly-reports/${id}`),
  remind: (caseId: number, input: WeeklyReportReminderInput) => request<WeeklyReports>('PUT', `/cases/${caseId}/weekly-report-reminder`, weeklyReportReminderInput(input)),
}
