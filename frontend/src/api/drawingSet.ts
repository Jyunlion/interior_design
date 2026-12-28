import { drawingPickInput, drawingSheetInput } from './pageInputs.ts'
import { request } from './request.ts'
import type { DrawingPickInput, DrawingSet, DrawingSheetInput } from './types.ts'

export const drawingSetApi = {
  skip: (caseId: number, input: DrawingSheetInput) => request<DrawingSet>('PUT', `/cases/${caseId}/drawing-set/sheet`, drawingSheetInput(input)),
  pick: (caseId: number, input: DrawingPickInput) => request<DrawingSet>('PUT', `/cases/${caseId}/drawing-set/pick`, drawingPickInput(input)),
}
