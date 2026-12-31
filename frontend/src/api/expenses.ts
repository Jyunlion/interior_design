import type { Expense, ExpenseInput, CaseProfit, Deposit, DepositInput, DepositRefundInput, MarkExpensesPaidInput } from './types.ts'
import { postOnce, request } from './request.ts'
import { expenseInput, markExpensesPaidInput, depositInput, depositRefundInput } from './pageInputs.ts'

export const expensesApi = {
  seeCaseProfit: (caseId: number) => request<CaseProfit | null>('POST', `/cases/${caseId}/profit/seen`),
  createExpense: (caseId: number, input: ExpenseInput, key: string) =>
    postOnce<Expense>(key, `/cases/${caseId}/expenses`, expenseInput(input)),
  updateExpense: (id: number, input: ExpenseInput) => request<Expense>('PUT', `/expenses/${id}`, expenseInput(input)),
  deleteExpense: (id: number) => request<void>('DELETE', `/expenses/${id}`),
  markExpensesPaid: (input: MarkExpensesPaidInput) => request<{ updated: number }>('POST', '/expenses/paid', markExpensesPaidInput(input)),
  createDeposit: (caseId: number, input: DepositInput, key: string) =>
    postOnce<Deposit>(key, `/cases/${caseId}/deposits`, depositInput(input)),
  updateDeposit: (id: number, input: DepositInput) => request<Deposit>('PUT', `/deposits/${id}`, depositInput(input)),
  deleteDeposit: (id: number) => request<void>('DELETE', `/deposits/${id}`),
  refundDeposit: (id: number, input: DepositRefundInput) => request<Deposit>('POST', `/deposits/${id}/refund`, depositRefundInput(input)),
  undoDepositRefund: (id: number) => request<Deposit>('DELETE', `/deposits/${id}/refund`),
  createDepositExpense: (id: number, input: ExpenseInput) => request<Deposit>('POST', `/deposits/${id}/expense`, expenseInput(input)),
}
