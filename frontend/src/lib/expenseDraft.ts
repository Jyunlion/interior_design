import type { ExpenseInput } from '../api/types.ts'

export type ExpenseDraft = { input: ExpenseInput; amount: string; invoiceNo: string; tradePending?: boolean }
