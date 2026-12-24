import type { CrewAssignment, WorkCalendar } from '../api/types.ts'
import { shortRange } from './crewDateChange.ts'
import { daysText, type VisitDates } from './scheduleBoard.ts'
import { crewCalendar, datesBetween, offReason } from './workCalendar.ts'

type SiteVisit = Pick<CrewAssignment, 'id' | 'trade' | 'startsOn' | 'endsOn' | 'doneAt' | 'sundayWork'>

type Moved = VisitDates & { id?: number; sundayWork?: boolean }

function workDays({ startsOn, endsOn, sundayWork }: Omit<Moved, 'id'>, calendar: WorkCalendar | undefined): string[] {
  const own = crewCalendar(calendar, sundayWork)
  return datesBetween(startsOn, endsOn || startsOn).filter((day) => !offReason(own, day))
}

export function siteOverlapText(visits: SiteVisit[], moved: Moved, calendar: WorkCalendar | undefined): string {
  const days = workDays(moved, calendar)
  return visits
    .filter(({ id, doneAt }) => id !== moved.id && doneAt === null)
    .map((visit) => ({ trade: visit.trade, shared: workDays(visit, calendar).filter((day) => days.includes(day)) }))
    .filter(({ shared }) => shared.length > 0)
    .map(({ trade, shared }) => `${trade} ${daysText(shared, (startsOn, endsOn) => shortRange({ startsOn, endsOn }))}`)
    .join('；')
}
