import type { Appointment, OpenMaterialOrder, ScheduledCrew, ScheduleSite, WorkCalendar } from '../api/types.ts'
import { proposedEnd } from './crewReschedule.ts'
import { addWorkingDays, crewCalendar, datesBetween, offReason } from './workCalendar.ts'
import { addDays, formatDayRange } from './dateText.ts'
import { offDayOf, doneOnDay, scheduledCrewsOnDay } from './crewsOnDay.ts'

export type BoardDay = { date: string; off: string; free: boolean }

type Placed = { start: number; span: number; lane: number }

export type BoardVisit = Placed & { crew: ScheduledCrew; days: ('work' | 'off' | 'clash')[]; startsEarlier: boolean; endsLater: boolean }

export type BoardMeeting = Placed & { appointment: Appointment }

export type BoardDelivery = Placed & { orders: OpenMaterialOrder[] }

export type BoardRow = { caseId: number; name: string; unbooked: boolean; days: BoardDay[]; visits: BoardVisit[]; meetings: BoardMeeting[]; deliveries: BoardDelivery[]; lanes: number }

export type Clash = { who: string; crews: ScheduledCrew[]; days: string[] }

export const newClientsRow = '新客見面'

function samePerson(a: ScheduledCrew, b: ScheduledCrew): boolean {
  const contact = a.insurance?.contactId
  return (a.crewName.trim() !== '' && a.crewName.trim() === b.crewName.trim()) || (contact !== undefined && contact === b.insurance?.contactId)
}

function peopleOn(crews: ScheduledCrew[], day: string): ScheduledCrew[][] {
  const people: ScheduledCrew[][] = []
  for (const crew of scheduledCrewsOnDay(crews, day).filter((visit) => visit.doneAt === null)) {
    const known = people.find((booked) => booked.some((visit) => samePerson(visit, crew)))
    if (known) {
      known.push(crew)
    } else {
      people.push([crew])
    }
  }
  return people
}

export function crewClashes(crews: ScheduledCrew[], days: string[], today: string): Clash[] {
  const clashes = new Map<string, Clash>()
  for (const day of days.filter((date) => date >= today)) {
    for (const booked of peopleOn(crews, day)) {
      if (new Set(booked.map((crew) => crew.caseId)).size < 2) {
        continue
      }
      const key = booked.map((crew) => crew.id).sort((a, b) => a - b).join('-')
      const known = clashes.get(key)
      if (known) {
        known.days.push(day)
      } else {
        clashes.set(key, { who: [...new Set(booked.map((crew) => crew.crewName.trim()).filter(Boolean))].join('／') || `${booked[0].trade}師傅`, crews: booked, days: [day] })
      }
    }
  }
  return [...clashes.values()]
}

export function daysText(days: string[], rangeText = formatDayRange): string {
  const ranges: { from: string; to: string }[] = []
  for (const day of days) {
    const last = ranges.at(-1)
    if (last && addDays(last.to, 1) === day) {
      last.to = day
    } else {
      ranges.push({ from: day, to: day })
    }
  }
  return ranges.map(({ from, to }) => rangeText(from, to)).join('、')
}

export function clashSites(clash: Clash, exceptCaseId?: number): string {
  return [...new Set(clash.crews.filter((crew) => crew.caseId !== exceptCaseId).map((crew) => crew.caseName))].join('、')
}

export function clashesOf(clashes: Clash[], crewId: number, day?: string): Clash[] {
  return clashes.filter((clash) => clash.crews.some((crew) => crew.id === crewId) && (day === undefined || clash.days.includes(day)))
}

function visitDays(crew: ScheduledCrew, days: string[], clashes: Clash[]): Omit<BoardVisit, 'lane'> | null {
  const shown = days.map((day) => scheduledCrewsOnDay([crew], day).length > 0)
  const within = days.map((day) => crew.startsOn <= day && day <= crew.endsOn)
  const used = shown.includes(true) ? shown : crew.doneAt === null ? within : []
  const start = used.indexOf(true)
  if (start < 0) {
    return null
  }
  const end = used.lastIndexOf(true)
  return {
    crew,
    start,
    span: end - start + 1,
    days: days.slice(start, end + 1).map((day) => (offDayOf(crew, day) && !doneOnDay(crew, day) ? 'off' : clashesOf(clashes, crew.id, day).length > 0 ? 'clash' : 'work')),
    startsEarlier: start === 0 && crew.startsOn < days[0],
    endsLater: end === days.length - 1 && crew.endsOn > days[end] && !doneOnDay(crew, days[end]),
  }
}

function placed<T extends { start: number; span: number }>(items: T[]): (T & { lane: number })[] {
  const laneEnds: number[] = []
  return items.map((item) => {
    const free = laneEnds.findIndex((end) => end <= item.start)
    const lane = free < 0 ? laneEnds.length : free
    laneEnds[lane] = item.start + item.span
    return { ...item, lane }
  })
}

type BoardInput = { from: string; today: string; days: number; sites: ScheduleSite[]; crews: ScheduledCrew[]; appointments: Appointment[]; deliveries?: OpenMaterialOrder[]; clashes: Clash[] }

export function boardDates(from: string, days: number): string[] {
  return Array.from({ length: days }, (_, index) => addDays(from, index))
}

export function boardRows({ from, today, days, sites, crews, appointments, deliveries = [], clashes }: BoardInput): BoardRow[] {
  const dates = boardDates(from, days)
  const newClient = (appointment: Appointment) => Boolean(appointment.intakeId)
  const names = new Map<number, string>()
  sites.forEach((site) => names.set(site.caseId, site.caseName))
  crews.forEach((crew) => names.set(crew.caseId, crew.caseName))
  appointments.filter((appointment) => !newClient(appointment)).forEach((appointment) => names.set(appointment.caseId, appointment.caseName))
  deliveries.filter((order) => dates.includes(order.expectedOn)).forEach((order) => names.set(order.caseId, order.caseName))

  function row(caseId: number, name: string, meetings: Appointment[]): BoardRow {
    const site = sites.find((each) => each.caseId === caseId)
    const calendar = site?.workCalendar
    const visits = crews.filter((crew) => crew.caseId === caseId).flatMap((crew) => visitDays(crew, dates, clashes) ?? [])
    const arrivals = dates.map((day) => deliveries.filter((order) => order.caseId === caseId && order.expectedOn === day))
    const items = placed(
      [
        ...visits.map((visit) => ({ visit, appointment: null, orders: null, start: visit.start, span: visit.span })),
        ...meetings.map((appointment) => ({ visit: null, appointment, orders: null, start: dates.indexOf(appointment.startsOn), span: 1 })).filter(({ start }) => start >= 0),
        ...arrivals.map((orders, start) => ({ visit: null, appointment: null, orders, start, span: 1 })).filter(({ orders }) => orders.length > 0),
      ].sort((a, b) => a.start - b.start || b.span - a.span),
    )
    return {
      caseId,
      name,
      unbooked: site?.unbooked === true && visits.length === 0,
      visits: items.flatMap(({ visit, lane }) => (visit ? { ...visit, lane } : [])),
      meetings: items.flatMap(({ appointment, start, span, lane }) => (appointment ? { appointment, start, span, lane } : [])),
      deliveries: items.flatMap(({ orders, start, span, lane }) => (orders ? { orders, start, span, lane } : [])),
      lanes: Math.max(1, ...items.map(({ lane }) => lane + 1)),
      days: dates.map((date, index) => {
        const off = offReason(calendar, date) || (visits.map(({ crew }) => (crew.coveredDays?.some((day) => day.date === date) ? '' : offDayOf(crew, date)?.reason)).find(Boolean) ?? '')
        const covered = visits.some((visit) => visit.start <= index && index < visit.start + visit.span)
        return { date, off, free: caseId > 0 && !off && !covered && date >= today }
      }),
    }
  }

  const rows = [...names].map(([caseId, name]) =>
    row(
      caseId,
      name,
      appointments.filter((appointment) => !newClient(appointment) && appointment.caseId === caseId),
    ),
  )
  const visitors = appointments.filter(newClient)
  return [...rows.sort((a, b) => a.caseId - b.caseId), ...(visitors.length > 0 ? [row(0, newClientsRow, visitors)] : [])]
}

export function bookCrewPath(caseId: number, day: string): string {
  return `/cases/${caseId}?tab=schedule&add=crew&on=${day}`
}

export type VisitDates = { startsOn: string; endsOn: string }

export function canMove(crew: ScheduledCrew, today: string): boolean {
  return crew.doneAt === null && crew.reschedule === null && crew.startsOn >= today
}

export function movedDates(crew: ScheduledCrew, siteCalendar: WorkCalendar | undefined, days: number): VisitDates {
  if (days === 0) {
    return { startsOn: crew.startsOn, endsOn: crew.endsOn }
  }
  const calendar = crewCalendar(siteCalendar, crew.sundayWork)
  const startsOn = days > 0 ? addWorkingDays(calendar, crew.startsOn, days) : earlierWorkingDay(calendar, crew.startsOn, -days)
  return { startsOn, endsOn: proposedEnd({ ...crew, workCalendar: siteCalendar }, startsOn, '') }
}

export function canExtend(crew: ScheduledCrew, today: string): boolean {
  return crew.doneAt === null && crew.reschedule === null && crew.startsOn < today && crew.endsOn >= today
}

export function extendedDates(crew: ScheduledCrew, siteCalendar: WorkCalendar | undefined, days: number): VisitDates {
  const calendar = crewCalendar(siteCalendar, crew.sundayWork)
  const endsOn = days > 0 ? addWorkingDays(calendar, crew.endsOn, days) : days < 0 ? earlierWorkingDay(calendar, crew.endsOn, -days) : crew.endsOn
  return { startsOn: crew.startsOn, endsOn }
}

function earlierWorkingDay(calendar: WorkCalendar | undefined, from: string, days: number): string {
  if (!calendar || calendar.offWeekdays.length >= 7) {
    return addDays(from, -days)
  }
  const before = datesBetween(addDays(from, -(days * 7 + 60)), addDays(from, -1)).filter((day) => !offReason(calendar, day))
  return before.at(-days) ?? addDays(from, -days)
}
