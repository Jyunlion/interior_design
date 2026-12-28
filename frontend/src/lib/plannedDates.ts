import type { Case } from '../api/types.ts'
import { fullDate, taipeiDay } from './dateText.ts'
import { daysBetween } from './todos.ts'

export function daysPastFinish(c: Case, today: string): number {
  return c.summary.delayRisks?.length ? 0 : finishOverdueDays(c, today)
}

export type PlannedDates = Pick<Case, 'startOn' | 'finishOn'> & { acceptedAt?: string | null }

export type PlanStatus = { text: string; late: boolean }

export const formatPlanDay = fullDate

export function finishOverdueDays(c: PlannedDates, today: string): number {
  if (!c.finishOn || c.acceptedAt || today <= c.finishOn) {
    return 0
  }
  return daysBetween(c.finishOn, today)
}

function acceptedLine(acceptedAt: string): string {
  return `已於 ${formatPlanDay(taipeiDay(acceptedAt))} 驗收`
}

export function planStatus(c: PlannedDates, today: string): PlanStatus | null {
  const { startOn, finishOn } = c
  if (c.acceptedAt) {
    return { text: acceptedLine(c.acceptedAt), late: false }
  }
  if (!startOn && !finishOn) {
    return null
  }
  const late = finishOverdueDays(c, today)
  if (late > 0) {
    return { text: `預計 ${formatPlanDay(finishOn)} 完工，已超過 ${late} 天`, late: true }
  }
  if (!finishOn) {
    const parts = [startOn && `${formatPlanDay(startOn)} 開工`, finishOn && `${formatPlanDay(finishOn)} 完工`].filter(Boolean)
    return { text: `預計 ${parts.join('，')}`, late: false }
  }
  if (startOn && today < startOn) {
    return { text: `預計 ${formatPlanDay(startOn)} 開工，${formatPlanDay(finishOn)} 完工`, late: false }
  }
  const left = daysBetween(today, finishOn)
  return { text: `預計 ${formatPlanDay(finishOn)} 完工，${left === 0 ? '就是今天' : `剩 ${left} 天`}`, late: false }
}

export function planRange(startOn = '', finishOn = '', acceptedAt?: string | null): string {
  if (acceptedAt) {
    return acceptedLine(acceptedAt)
  }
  if (startOn && finishOn) {
    return `預計工期 ${formatPlanDay(startOn)}～${formatPlanDay(finishOn)}`
  }
  if (finishOn) {
    return `預計 ${formatPlanDay(finishOn)} 完工`
  }
  return startOn ? `預計 ${formatPlanDay(startOn)} 開工` : ''
}
