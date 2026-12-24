import type { CaseCrewAssignment, WorkCalendar } from '../api/types.ts'
import { addDays } from './schedule.ts'
import { daysBetween } from './todos.ts'
import { crewCalendar, workingDaysBetween } from './workCalendar.ts'

export type VisitGroup = 'now' | 'closing' | 'coming' | 'finished'

export const visitGroups: VisitGroup[] = ['now', 'closing', 'coming', 'finished']

type Dated = Pick<CaseCrewAssignment, 'startsOn' | 'endsOn' | 'doneAt'>

export function visitGroup({ startsOn, endsOn, doneAt }: Dated, today: string, settled: boolean): VisitGroup {
  if (settled) {
    return 'finished'
  }
  if (doneAt !== null || endsOn < today) {
    return 'closing'
  }
  return startsOn <= today ? 'now' : 'coming'
}

export type VisitTape = { days: number; gone: number }

const longestTape = 30

export function visitTape(visit: Dated & { sundayWork?: boolean }, calendar: WorkCalendar | undefined, today: string): VisitTape {
  const own = crewCalendar(calendar, visit.sundayWork)
  const days = Math.max(workingDaysBetween(own, visit.startsOn, visit.endsOn), 1)
  if (visit.doneAt !== null || visit.endsOn < today) {
    return { days, gone: days }
  }
  return { days, gone: visit.startsOn > today ? 0 : Math.min(workingDaysBetween(own, visit.startsOn, today), days) }
}

export function tapeTicks({ days }: VisitTape): number {
  return Math.min(days, longestTape)
}

export function dayOfVisit({ days, gone }: VisitTape): string {
  return days > 1 && gone > 0 ? `第 ${gone} 天，共 ${days} 天` : ''
}

export function emptyDaysBefore(visit: Dated, earlier: Dated[], calendar: WorkCalendar | undefined, today: string): number {
  const busyUntil = earlier.filter(({ doneAt }) => doneAt === null).reduce((latest, { endsOn }) => (endsOn > latest ? endsOn : latest), today)
  return workingDaysBetween(calendar, addDays(busyUntil, 1), addDays(visit.startsOn, -1))
}

export function untilText(startsOn: string, today: string): string {
  const days = daysBetween(today, startsOn)
  return days === 1 ? '明天進場' : `${days} 天後進場`
}

export function photosOf(visit: Pick<CaseCrewAssignment, 'photoIds' | 'photoItems'>): number {
  return new Set([...visit.photoIds, ...(visit.photoItems ?? []).flatMap(({ photoIds }) => photoIds)]).size
}
