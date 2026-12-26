import type { Case } from '../api/types.ts'
import { formatMoney } from './format.ts'

type Limited = Pick<Case, 'clientLimit' | 'budget'>

export function overLimit(limit: number | undefined, total: number): number {
  return limit ? Math.max(total - limit, 0) : 0
}

export function overLimitUnlessBudget(caseData: Limited | null | undefined, total: number): number {
  return caseData && caseData.clientLimit !== caseData.budget ? overLimit(caseData.clientLimit, total) : 0
}

export function overLimitText(over: number): string {
  return over > 0 ? `比業主說的上限多 ${formatMoney(over)}` : ''
}

export function trialTarget({ clientLimit, budget }: Limited, triedBefore = 0): number {
  return clientLimit || triedBefore || budget || 0
}
