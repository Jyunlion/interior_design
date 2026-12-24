import type { CrewAssignment, ExpenseInput } from '../api/types.ts'
import { laborPayDue } from './crewLabor.ts'
import { formatMoney } from './format.ts'
import { countedPay, payBalance } from './payBalance.ts'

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

type PaidCrew = Pick<CrewAssignment, 'agreedPay' | 'dayRate' | 'laborDays' | 'claimedPay' | 'chargedPay' | 'directPay'>

function deductedText(claimed: number, direct = 0): string {
  const parts = [claimed > 0 ? `師傅請款 ${formatMoney(claimed)}` : '', direct > 0 ? `另外記的 ${formatMoney(direct)}` : ''].filter(Boolean)
  return parts.length > 0 ? `，已扣${parts.join('、')}` : ''
}

export function crewPayExpense(crew: PaidCrew): Pick<ExpenseInput, 'amount' | 'note'> | null {
  const claimed = crew.chargedPay ?? crew.claimedPay
  const counted = countedPay({ claimed, direct: crew.directPay })
  const deducted = deductedText(claimed, crew.directPay)
  if (crew.dayRate) {
    const labor = laborPayDue(crew.dayRate, crew.laborDays ?? [], counted)
    return labor.due > 0 ? { amount: labor.due, note: `點工 ${labor.workerDays} 工 × 每工 ${formatMoney(crew.dayRate)}${deducted}` } : null
  }
  if (!crew.agreedPay) {
    return null
  }
  const due = payBalance(crew.agreedPay, counted).left
  return due > 0 ? { amount: due, note: `包工 議定 ${formatMoney(crew.agreedPay)}${deducted}` } : null
}
