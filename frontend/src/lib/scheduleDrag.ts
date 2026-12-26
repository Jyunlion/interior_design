import type { ScheduledCrew, WorkCalendar } from '../api/types.ts'
import { bookingConflicts } from './crews.ts'
import { monthName } from './dateText.ts'
import { addDays, formatDayRange } from './schedule.ts'
import { type BoardDay, type BoardVisit, bookCrewPath, canExtend, canMove, extendedDates, movedDates, type VisitDates } from './scheduleBoard.ts'
import { crewCalendar, offReason, workingDaysBetween } from './workCalendar.ts'

export type VisitChange = { moved: number; extended: number }

export type ProposedVisit = { crew: ScheduledCrew; dates: VisitDates }

export type VisitEdge = keyof VisitChange

export type ProposedSpan = { start: number; span: number; days: BoardVisit['days']; startsEarlier: boolean; endsLater: boolean }

export type PickedDays = VisitDates & { start: number; span: number; workDays: number }

export const unchanged: VisitChange = { moved: 0, extended: 0 }

export const maxChange = 60

export function isChanged({ moved, extended }: VisitChange): boolean {
  return moved !== 0 || extended !== 0
}

export function canChange(crew: ScheduledCrew, today: string): Record<VisitEdge, boolean> {
  const moved = canMove(crew, today)
  return { moved, extended: moved || canExtend(crew, today) }
}

export function changedDates(crew: ScheduledCrew, calendar: WorkCalendar | undefined, { moved, extended }: VisitChange): VisitDates {
  return extendedDates({ ...crew, ...movedDates(crew, calendar, moved) }, calendar, extended)
}

export function isAllowed(crew: ScheduledCrew, calendar: WorkCalendar | undefined, change: VisitChange, today: string): boolean {
  if (Math.abs(change.moved) > maxChange || Math.abs(change.extended) > maxChange) {
    return false
  }
  const { startsOn, endsOn } = changedDates(crew, calendar, change)
  return (change.moved >= 0 || startsOn >= today) && (change.extended >= 0 || (endsOn >= today && endsOn >= startsOn))
}

export function stepChange(crew: ScheduledCrew, calendar: WorkCalendar | undefined, change: VisitChange, edge: VisitEdge, step: 1 | -1, today: string): VisitChange {
  const next = { ...change, [edge]: change[edge] + step }
  return canChange(crew, today)[edge] && isAllowed(crew, calendar, next, today) ? next : change
}

export function draggedChange(crew: ScheduledCrew, calendar: WorkCalendar | undefined, edge: VisitEdge, dayOffset: number, today: string): VisitChange {
  const day = edge === 'moved' ? 'startsOn' : 'endsOn'
  const later = dayOffset > 0
  const target = addDays(crew[day], dayOffset)
  const dayAfter = (change: VisitChange) => changedDates(crew, calendar, change)[day]
  const stopsBefore = later === (edge === 'extended')
  const short = (change: VisitChange) => (later ? dayAfter(change) < target : dayAfter(change) > target)
  const onTarget = (change: VisitChange) => dayAfter(change) === target
  let change = unchanged
  for (let next = stepChange(crew, calendar, change, edge, later ? 1 : -1, today); short(change) && next !== change; next = stepChange(crew, calendar, change, edge, later ? 1 : -1, today)) {
    if (stopsBefore && !short(next) && !onTarget(next)) {
      break
    }
    change = next
  }
  return change
}

export function proposedSpan({ crew, dates }: ProposedVisit, calendar: WorkCalendar | undefined, board: string[], clashDays: string[]): ProposedSpan | null {
  const days = board.filter((day) => dates.startsOn <= day && day <= dates.endsOn)
  if (days.length === 0) {
    return null
  }
  const own = crewCalendar(calendar, crew.sundayWork, crew.coveredDays)
  return {
    start: board.indexOf(days[0]),
    span: days.length,
    days: days.map((day) => (offReason(own, day) ? 'off' : clashDays.includes(day) ? 'clash' : 'work')),
    startsEarlier: dates.startsOn < board[0],
    endsLater: dates.endsOn > board[board.length - 1],
  }
}

export type ProposedClash = { days: string[]; sites: string }

export function proposedClash({ crew, dates }: ProposedVisit, calendar: WorkCalendar | undefined, crews: ScheduledCrew[], board: string[]): ProposedClash {
  const booked = (startsOn: string, endsOn: string) => bookingConflicts(crews, { crewName: crew.crewName, startsOn, endsOn, sundayWork: crew.sundayWork }, calendar, crew.id).filter(({ doneAt, caseId }) => doneAt === null && caseId !== crew.caseId)
  return {
    days: board.filter((day) => dates.startsOn <= day && day <= dates.endsOn && booked(day, day).length > 0),
    sites: [...new Set(booked(dates.startsOn, dates.endsOn).map(({ caseName }) => caseName))].join('、'),
  }
}

export function pickedDays(days: BoardDay[], from: number, to: number): PickedDays | null {
  const within = (index: number) => index >= Math.min(from, to) && index <= Math.max(from, to)
  const start = days.findIndex((day, index) => within(index) && day.free)
  const end = days.findLastIndex((day, index) => within(index) && day.free)
  if (start < 0) {
    return null
  }
  return { startsOn: days[start].date, endsOn: days[end].date, start, span: end - start + 1, workDays: days.slice(start, end + 1).filter(({ off }) => !off).length }
}

export function bookDaysPath(caseId: number, { startsOn, endsOn }: VisitDates): string {
  return endsOn > startsOn ? `${bookCrewPath(caseId, startsOn)}&until=${endsOn}` : bookCrewPath(caseId, startsOn)
}

export function datesWithLength({ startsOn, endsOn }: VisitDates, workDays: number): string {
  return `${formatDayRange(startsOn, endsOn)}・${workDays} 天`
}

export function workDaysOf(crew: ScheduledCrew, calendar: WorkCalendar | undefined, { startsOn, endsOn }: VisitDates): number {
  return workingDaysBetween(crewCalendar(calendar, crew.sundayWork, crew.coveredDays), startsOn, endsOn)
}

export type MonthSpan = { label: string; start: number; span: number }

export function monthSpans(board: string[]): MonthSpan[] {
  const spans: MonthSpan[] = []
  board.forEach((day, start) => {
    const label = monthName(day)
    const last = spans.at(-1)
    if (last?.label === label) {
      last.span++
    } else {
      spans.push({ label, start, span: 1 })
    }
  })
  return spans
}

export function dayEdge(day: string): 'month' | 'week' | '' {
  const [year, month, date] = day.split('-').map(Number)
  if (date === 1) {
    return 'month'
  }
  return new Date(Date.UTC(year, month - 1, date)).getUTCDay() === 1 ? 'week' : ''
}
