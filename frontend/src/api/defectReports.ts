import { defectAcceptancesInput, defectAnswersToldInput, defectDeclineInput } from './inputs.ts'
import type { DefectAcceptInput, DefectReport } from './types.ts'
import { request } from './request.ts'

export const defectReportsApi = {
  list: (caseId: number) => request<DefectReport[]>('GET', `/cases/${caseId}/defect-reports`),
  accept: (caseId: number, items: DefectAcceptInput[]) => request<DefectReport[]>('POST', `/cases/${caseId}/defect-reports/accept`, defectAcceptancesInput({ items })),
  told: (caseId: number, ids: number[]) => request<void>('POST', `/cases/${caseId}/defect-reports/told`, defectAnswersToldInput({ ids })),
  decline: (id: number, reply: string) => request<void>('POST', `/defect-reports/${id}/decline`, defectDeclineInput({ reply })),
  reopen: (id: number) => request<void>('POST', `/defect-reports/${id}/reopen`),
}
