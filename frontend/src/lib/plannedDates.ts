import type { Case } from '../api/types.ts'
import { daysBetween } from './todos.ts'

export type PlannedDates = Pick<Case, 'startOn' | 'finishOn'> & { acceptedAt?: string | null }

export type PlanStatus = { text: string; late: boolean }

export function formatPlanDay(isoDate: string): string {
  const [year, month, day] = isoDate.split('-').map(Number)
  return `${year}/${month}/${day}`
}

export function finishOverdueDays(c: PlannedDates, today: string): number {
  if (!c.finishOn || c.acceptedAt || today <= c.finishOn) {
    return 0
  }
  return daysBetween(c.finishOn, today)
}

export function planStatus(c: PlannedDates, today: string): PlanStatus | null {
  const { startOn, finishOn } = c
  if (!startOn && !finishOn) {
    return null
  }
  const late = finishOverdueDays(c, today)
  if (late > 0) {
    return { text: `預計 ${formatPlanDay(finishOn)} 完工，已超過 ${late} 天`, late: true }
  }
  if (c.acceptedAt || !finishOn) {
    const parts = [startOn && `${formatPlanDay(startOn)} 開工`, finishOn && `${formatPlanDay(finishOn)} 完工`].filter(Boolean)
    return { text: `預計 ${parts.join('，')}`, late: false }
  }
  if (startOn && today < startOn) {
    return { text: `預計 ${formatPlanDay(startOn)} 開工，${formatPlanDay(finishOn)} 完工`, late: false }
  }
  const left = daysBetween(today, finishOn)
  return { text: `預計 ${formatPlanDay(finishOn)} 完工，${left === 0 ? '就是今天' : `剩 ${left} 天`}`, late: false }
}

export function planRange(startOn = '', finishOn = ''): string {
  if (startOn && finishOn) {
    return `預計工期 ${formatPlanDay(startOn)}～${formatPlanDay(finishOn)}`
  }
  if (finishOn) {
    return `預計 ${formatPlanDay(finishOn)} 完工`
  }
  return startOn ? `預計 ${formatPlanDay(startOn)} 開工` : ''
}
