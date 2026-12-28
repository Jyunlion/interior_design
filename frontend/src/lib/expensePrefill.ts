import type { ExpenseInput } from '../api/types.ts'

export type ExpensePrefill = Pick<ExpenseInput, 'payee' | 'trade'> & Partial<Pick<ExpenseInput, 'amount' | 'note'>>

function prefillAmount(text: string | null): number {
  const amount = Number(text)
  return Number.isSafeInteger(amount) && amount > 0 ? amount : 0
}

export function expensePrefill(params: URLSearchParams): ExpensePrefill | undefined {
  const payee = params.get('payee')
  if (!payee && params.get('add') !== 'expense') {
    return undefined
  }
  return { payee: payee ?? '', trade: params.get('trade') ?? '', amount: prefillAmount(params.get('amount')), note: params.get('note') ?? '' }
}
