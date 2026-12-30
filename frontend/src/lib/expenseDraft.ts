import type { ExpenseInput } from '../api/types.ts'
import { formatNearDate, todayInTaipei } from './format.ts'

export type ExpenseDraft = { input: ExpenseInput; amount: string; invoiceNo: string; tradePending?: boolean }

export const emptyExpense = (): ExpenseInput => ({ spentOn: todayInTaipei(), payee: '', trade: '', amount: 0, note: '', paid: true, paidOn: todayInTaipei(), photoIds: [], reimbursable: false, expectedPayOn: '', invoiceNo: '' })

export function expenseMoreMatters({ note, invoiceNo, reimbursable, paid }: ExpenseInput): boolean {
  return note.trim() !== '' || invoiceNo.trim() !== '' || reimbursable || !paid
}

export function expenseMoreSummary({ spentOn, paid, paidOn, expectedPayOn, trade, note, invoiceNo, reimbursable }: ExpenseInput, today: string): string {
  const day = (date: string) => (date === today ? '今天' : formatNearDate(date))
  const payment = paid ? (paidOn && paidOn !== spentOn ? `${day(paidOn)}付` : '已付') : expectedPayOn ? `還沒付，${day(expectedPayOn)}付` : '還沒付'
  return [reimbursable && '代墊', spentOn && day(spentOn), payment, trade.trim(), note.trim(), invoiceNo.trim()].filter(Boolean).join('・')
}
