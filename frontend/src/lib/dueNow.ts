import type { ShareMoney, ShareMoneyLine } from '../api/types.ts'
import { stillDue } from './moneyLineState.ts'

export const moneyCardId = 'money-card-title'

const billedStatuses = new Set<ShareMoneyLine['status']>(['requested', 'partial', 'overdue'])

export type DueNow = { billed: ShareMoneyLine[]; due: ShareMoneyLine[]; total: number; firstDue?: string }

export function dueNow(money: ShareMoney): DueNow {
  const billed = [...money.construction.lines, ...money.designFees.lines, ...money.advances.lines].filter((line) => billedStatuses.has(line.status))
  const due = billed.filter((line) => stillDue(line) > 0)
  const [firstDue] = due.map((line) => line.dueOn ?? '').filter(Boolean).sort()
  return { billed, due, total: due.reduce((sum, line) => sum + stillDue(line), 0), firstDue }
}
