import type { CashBalance, CashMove } from '../api/types.ts'
import { installmentPath } from './billingTrigger.ts'
import { formatMoney, formatNearDate, parseMoney } from './format.ts'
import { studioCostPath } from './studioCosts.ts'

export const phoneBalanceKey = 'cashFlowOpeningBalance'

export function phoneBalance(): number | null {
  try {
    const text = localStorage.getItem(phoneBalanceKey) ?? ''
    return text.trim() === '' ? null : parseMoney(text)
  } catch {
    return null
  }
}

export function forgetPhoneBalance(): void {
  try {
    localStorage.removeItem(phoneBalanceKey)
  } catch {
    return
  }
}

export function bareAmount(amount: number): string {
  return formatMoney(amount).replace(/^(-?)NT\$\s/, '$1')
}

export function balanceStory({ amount, enteredOn, moneyIn, moneyOut, moves, check }: CashBalance, today: string): string {
  const day = enteredOn === today ? '今天' : `${formatNearDate(enteredOn)} `
  const start = check === 'from_phone' ? `手機上原本填的 ${bareAmount(amount)}` : `${day}填 ${bareAmount(amount)}`
  if (moves.length === 0) {
    return `${start}，之後沒有收付`
  }
  const since = [moneyIn > 0 && `收\u00a0${bareAmount(moneyIn)}`, moneyOut > 0 && `付\u00a0${bareAmount(moneyOut)}`].filter(Boolean)
  return `${start}，之後${since.join('、')}`
}

export function checkQuestion({ check, enteredOn, moves }: CashBalance): string {
  switch (check) {
    case 'from_phone':
      return '不知道這個金額是哪天填的，和銀行對一下。'
    case 'old':
      return `${formatNearDate(enteredOn)} 之後沒有和銀行對過。`
    case 'many_moves':
      return `${formatNearDate(enteredOn)} 之後有 ${moves.length} 筆收付，和銀行對一下。`
    default:
      return ''
  }
}

export function includedCosts({ studioCostsIncluded = [], enteredOn }: CashBalance, today: string): string {
  if (studioCostsIncluded.length === 0 || enteredOn !== today) {
    return ''
  }
  const costs = studioCostsIncluded.map(({ name, amount }) => `${name}\u00a0${bareAmount(amount)}`).join('、')
  return `今天要付的${costs}，當作填的時候已經付了；還沒付的話，填的金額先減掉。`
}

export function moveLink({ kind, id, caseId, milestoneId }: CashMove): string {
  if (kind === 'studio_cost') {
    return studioCostPath(id)
  }
  if (milestoneId) {
    return installmentPath(caseId, milestoneId)
  }
  if (kind === 'client_refund') {
    return `/cases/${caseId}/settlement`
  }
  return `/cases/${caseId}?tab=${kind === 'expense' ? 'expenses' : 'deposits'}`
}
