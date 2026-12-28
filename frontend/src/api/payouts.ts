import { crewBankAccount, payoutPaidInput, payoutsFinishInput, payoutsInput } from './pageInputs.ts'
import type { CrewBankAccount, PayoutBoard, PayoutExpense, PayoutPaidInput } from './types.ts'
import { request } from './request.ts'

export const payoutsApi = {
  board: () => request<PayoutBoard>('GET', '/payouts'),
  start: (expenses: PayoutExpense[]) => request<PayoutBoard>('POST', '/payouts', payoutsInput({ expenses })),
  pay: (id: number, input: PayoutPaidInput) => request<PayoutBoard>('POST', `/payouts/${id}/paid`, payoutPaidInput(input)),
  undo: (id: number) => request<PayoutBoard>('POST', `/payouts/${id}/undo`),
  refresh: (id: number) => request<PayoutBoard>('POST', `/payouts/${id}/refresh`),
  told: (id: number) => request<PayoutBoard>('POST', `/payouts/${id}/told`),
  drop: (id: number) => request<PayoutBoard>('DELETE', `/payouts/${id}`),
  finish: (ids: number[], noNotice: boolean) => request<PayoutBoard>('POST', '/payouts/finish', payoutsFinishInput({ ids, noNotice })),
  saveAccount: (contactId: number, account: CrewBankAccount) => request<CrewBankAccount>('PUT', `/crew-contacts/${contactId}/bank-account`, crewBankAccount(account)),
  deleteAccount: (contactId: number) => request<void>('DELETE', `/crew-contacts/${contactId}/bank-account`),
}
