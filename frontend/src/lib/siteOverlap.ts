import type { CrewAssignment, WorkCalendar } from '../api/types.ts'
import { shortRange } from './crewDateChange.ts'
import { daysText, type VisitDates } from './scheduleBoard.ts'
import { crewCalendar, datesBetween, offReason } from './workCalendar.ts'

type SiteVisit = Pick<CrewAssignment, 'id' | 'trade' | 'startsOn' | 'endsOn' | 'doneAt' | 'sundayWork' | 'coveredDays'>

type Moved = VisitDates & { id?: number; sundayWork?: boolean } & Pick<CrewAssignment, 'coveredDays'>

function workDays({ startsOn, endsOn, sundayWork, coveredDays }: Omit<Moved, 'id'>, calendar: WorkCalendar | undefined): string[] {
  const own = crewCalendar(calendar, sundayWork, coveredDays)
  return datesBetween(startsOn, endsOn || startsOn).filter((day) => !offReason(own, day))
}

type RangeText = (startsOn: string, endsOn: string) => string

type SharedDays = { id: number; trade: string; days: (range: RangeText) => string }

export function sharedSiteDays(visits: SiteVisit[], moved: Moved, calendar: WorkCalendar | undefined): SharedDays[] {
  const days = workDays(moved, calendar)
  return visits
    .filter(({ id, doneAt }) => id !== moved.id && doneAt === null)
    .map((visit) => ({ visit, shared: workDays(visit, calendar).filter((day) => days.includes(day)) }))
    .filter(({ shared }) => shared.length > 0)
    .map(({ visit, shared }) => ({ id: visit.id, trade: visit.trade, days: (range) => daysText(shared, range) }))
}

export function siteOverlapText(visits: SiteVisit[], moved: Moved, calendar: WorkCalendar | undefined): string {
  return sharedSiteDays(visits, moved, calendar)
    .map(({ trade, days }) => `${trade} ${days((startsOn, endsOn) => shortRange({ startsOn, endsOn }))}`)
    .join('；')
}
