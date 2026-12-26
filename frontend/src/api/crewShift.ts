import { crewShiftInput, crewShiftUndoInput, shiftNoticeInput } from './inputs.ts'
import type { CrewDates, CrewShiftInput, CrewShiftPlan, ShiftNotice } from './types.ts'
import { request } from './request.ts'

export type ShiftQuery = CrewDates & { crewName?: string; sundayWork?: boolean; picked?: number[] }

function previewQuery({ startsOn, endsOn, crewName, sundayWork, picked }: ShiftQuery): string {
  return new URLSearchParams({ startsOn, endsOn, ...(crewName && { crewName }), ...(sundayWork !== undefined && { sundayWork: String(sundayWork) }), ...(picked && { picked: picked.join(',') }) }).toString()
}

export const crewShiftApi = {
  preview: (visitId: number, query: ShiftQuery) => request<CrewShiftPlan>('GET', `/schedule/${visitId}/shift?${previewQuery(query)}`),
  apply: (visitId: number, input: CrewShiftInput) => request<ShiftNotice>('POST', `/schedule/${visitId}/shift`, crewShiftInput(input)),
  notices: (caseId?: number) => request<ShiftNotice[]>('GET', caseId === undefined ? '/shift-notices' : `/cases/${caseId}/shift-notices`),
  told: (caseId: number, key: string, sent: string) => request<void>('POST', `/cases/${caseId}/shift-notice`, shiftNoticeInput({ key, sent, done: false })),
  done: (caseId: number, key: string) => request<void>('POST', `/cases/${caseId}/shift-notice`, shiftNoticeInput({ key, sent: '', done: true })),
  undo: (caseId: number, key: string) => request<void>('POST', `/cases/${caseId}/shift-undo`, crewShiftUndoInput({ key })),
}
