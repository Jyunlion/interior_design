import { constructionContractInput } from './inputs.ts'
import type { ConstructionContract, ConstructionContractInput } from './types.ts'
import { request } from './request.ts'

function act(id: number, action: string): Promise<ConstructionContract> {
  return request('POST', `/construction-contracts/${id}/${action}`)
}

export const contractsApi = {
  list: (caseId: number) => request<ConstructionContract[]>('GET', `/cases/${caseId}/construction-contracts`),
  start: (caseId: number) => request<ConstructionContract>('POST', `/cases/${caseId}/construction-contracts`),
  get: (id: number) => request<ConstructionContract>('GET', `/construction-contracts/${id}`),
  update: (id: number, input: ConstructionContractInput) => request<ConstructionContract>('PUT', `/construction-contracts/${id}`, constructionContractInput(input)),
  remove: (id: number) => request<void>('DELETE', `/construction-contracts/${id}`),
  send: (id: number) => act(id, 'send'),
  withdraw: (id: number) => act(id, 'withdraw'),
  stop: (id: number) => act(id, 'stop'),
  recordReminder: (id: number) => act(id, 'reminded'),
}
