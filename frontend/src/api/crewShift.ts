import { request } from './client.ts'
import { crewShiftInput, crewShiftUndoInput } from './inputs.ts'
import type { CrewDates, CrewShiftInput, CrewShiftPlan, CrewShiftResult } from './types.ts'

export type ShiftQuery = CrewDates & { crewName?: string; sundayWork?: boolean; picked?: number[] }

function previewQuery({ startsOn, endsOn, crewName, sundayWork, picked }: ShiftQuery): string {
  return new URLSearchParams({ startsOn, endsOn, ...(crewName && { crewName }), ...(sundayWork !== undefined && { sundayWork: String(sundayWork) }), ...(picked && { picked: picked.join(',') }) }).toString()
}

export const crewShiftApi = {
  preview: (visitId: number, query: ShiftQuery) => request<CrewShiftPlan>('GET', `/schedule/${visitId}/shift?${previewQuery(query)}`),
  apply: (visitId: number, input: CrewShiftInput) => request<CrewShiftResult>('POST', `/schedule/${visitId}/shift`, crewShiftInput(input)),
  undo: (caseId: number, key: string) => request<void>('POST', `/cases/${caseId}/shift-undo`, crewShiftUndoInput({ key })),
}
