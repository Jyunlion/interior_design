import type { CrewWeekPerson, CrewWeekState } from '../api/types.ts'
import { addDays } from './schedule.ts'

export const crewWeekPath = '/schedule/week'

const daysInWeek = 7

function daysAfterMonday(isoDate: string): number {
  const [year, month, day] = isoDate.split('-').map(Number)
  return (new Date(Date.UTC(year, month - 1, day)).getUTCDay() + daysInWeek - 1) % daysInWeek
}

export function thisMonday(today: string): string {
  return addDays(today, -daysAfterMonday(today))
}

export function comingMonday(today: string): string {
  return addDays(thisMonday(today), daysInWeek)
}

export function weekPlanTime(today: string): boolean {
  return daysAfterMonday(today) >= 4
}

const waitingToSend: readonly CrewWeekState[] = ['changed', 'unsent']

export function needsSending({ state }: Pick<CrewWeekPerson, 'state'>): boolean {
  return waitingToSend.includes(state)
}
