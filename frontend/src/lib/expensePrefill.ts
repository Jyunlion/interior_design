import type { CrewAssignment, ExpenseInput } from '../api/types.ts'
import { laborPayDue } from './crewLabor.ts'
import { formatMoney } from './format.ts'
import { payBalance } from './payBalance.ts'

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

type PaidCrew = Pick<CrewAssignment, 'agreedPay' | 'dayRate' | 'laborDays' | 'claimedPay' | 'chargedPay'>

function claimedText(claimed: number): string {
  return claimed > 0 ? `，已扣師傅請款 ${formatMoney(claimed)}` : ''
}

export function crewPayExpense(crew: PaidCrew): Pick<ExpenseInput, 'amount' | 'note'> | null {
  const charged = crew.chargedPay ?? crew.claimedPay
  if (crew.dayRate) {
    const labor = laborPayDue(crew.dayRate, crew.laborDays ?? [], charged)
    return labor.due > 0 ? { amount: labor.due, note: `點工 ${labor.workerDays} 工 × 每工 ${formatMoney(crew.dayRate)}${claimedText(charged)}` } : null
  }
  if (!crew.agreedPay) {
    return null
  }
  const due = payBalance(crew.agreedPay, charged).left
  return due > 0 ? { amount: due, note: `包工 議定 ${formatMoney(crew.agreedPay)}${claimedText(charged)}` } : null
}
