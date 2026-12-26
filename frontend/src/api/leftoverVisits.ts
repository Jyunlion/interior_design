import { visitsCalledOffInput } from './inputs.ts'
import type { LeftoverVisits } from './types.ts'
import { request } from './request.ts'

const change = (action: 'call-off' | 'undo' | 'told') => (caseId: number, visitIds: number[]) =>
  request<LeftoverVisits>('POST', `/cases/${caseId}/leftover-visits/${action}`, visitsCalledOffInput({ visitIds }))

export const leftoverVisitsApi = {
  list: (caseId: number) => request<LeftoverVisits>('GET', `/cases/${caseId}/leftover-visits`),
  callOff: change('call-off'),
  undo: change('undo'),
  told: change('told'),
}
