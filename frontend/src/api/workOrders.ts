import type { CrewAssignment, CrewWorkOrderDraft, CrewWorkOrderInput } from './types.ts'
import { request } from './request.ts'
import { crewWorkOrderInput, crewWorkOrderSkipInput } from './pageInputs.ts'

export const workOrdersApi = {
  draft: (visitId: number) => request<CrewWorkOrderDraft>('GET', `/schedule/${visitId}/work-order-draft`),
  save: (visitId: number, input: CrewWorkOrderInput) => request<CrewAssignment>('POST', `/schedule/${visitId}/work-orders`, crewWorkOrderInput(input)),
  withdraw: (visitId: number, id: number) => request<CrewAssignment>('DELETE', `/schedule/${visitId}/work-orders/${id}`),
  skip: (visitId: number, sourceKeys: string[]) => request<CrewAssignment>('POST', `/schedule/${visitId}/work-orders/skip`, crewWorkOrderSkipInput({ sourceKeys })),
}
