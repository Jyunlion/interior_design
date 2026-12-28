import type { AwayPeriod, AwayPeriodInput, AwayPlan, AwaySent } from './types.ts'
import { awayPeriodInput, awaySentInput } from './pageInputs.ts'
import { request } from './request.ts'

export const awayApi = {
  plan: (id: number) => request<AwayPlan>('GET', `/away-periods/${id}`),
  create: (input: AwayPeriodInput) => request<AwayPeriod>('POST', '/away-periods', awayPeriodInput(input)),
  update: (id: number, input: AwayPeriodInput) => request<AwayPeriod>('PUT', `/away-periods/${id}`, awayPeriodInput(input)),
  remove: (id: number) => request<void>('DELETE', `/away-periods/${id}`),
  recordSent: (id: number, person: string) => request<AwaySent>('POST', `/away-periods/${id}/sent`, awaySentInput({ person })),
}
