import { laborReceiptInput } from './pageInputs.ts'
import type { LaborReceiptDesk, LaborReceiptInput } from './types.ts'
import { request } from './request.ts'

export const laborReceiptsApi = {
  draft: (expenseId: number) => request<LaborReceiptDesk>('GET', `/labor-receipts/draft?expense=${expenseId}`),
  get: (id: number) => request<LaborReceiptDesk>('GET', `/labor-receipts/${id}`),
  create: (input: LaborReceiptInput) => request<LaborReceiptDesk>('POST', '/labor-receipts', laborReceiptInput(input)),
  update: (id: number, input: LaborReceiptInput) => request<LaborReceiptDesk>('PUT', `/labor-receipts/${id}`, laborReceiptInput(input)),
  markReturned: (id: number) => request<LaborReceiptDesk>('POST', `/labor-receipts/${id}/returned`),
  markWaiting: (id: number) => request<LaborReceiptDesk>('POST', `/labor-receipts/${id}/waiting`),
  deleteReceipt: (id: number) => request<void>('DELETE', `/labor-receipts/${id}`),
}
