import { drawingPickInput, drawingReminderInput, drawingSheetInput } from './pageInputs.ts'
import { request } from './request.ts'
import type { DrawingPickInput, DrawingReminderInput, DrawingSet, DrawingSheetInput } from './types.ts'

export const drawingSetApi = {
  skip: (caseId: number, input: DrawingSheetInput) => request<DrawingSet>('PUT', `/cases/${caseId}/drawing-set/sheet`, drawingSheetInput(input)),
  pick: (caseId: number, input: DrawingPickInput) => request<DrawingSet>('PUT', `/cases/${caseId}/drawing-set/pick`, drawingPickInput(input)),
  remind: (caseId: number, input: DrawingReminderInput) => request<DrawingSet>('PUT', `/cases/${caseId}/drawing-set/reminder`, drawingReminderInput(input)),
}
