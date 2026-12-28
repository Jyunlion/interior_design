import { belongingsInput, cabinetsHoldInput } from './pageInputs.ts'
import { request } from './request.ts'
import type { Belongings, CabinetHoldsInput, StorageCheck } from './types.ts'

export const storageApi = {
  get: (caseId: number) => request<StorageCheck>('GET', `/cases/${caseId}/storage`),
  saveBelongings: (caseId: number, amounts: Belongings) => request<Belongings>('PUT', `/cases/${caseId}/storage/belongings`, belongingsInput({ amounts })),
  setHolds: (caseId: number, cabinets: CabinetHoldsInput[]) => request<StorageCheck>('PUT', `/cases/${caseId}/storage/cabinets`, cabinetsHoldInput({ cabinets })),
}
