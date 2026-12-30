import type { CaseCrewAssignment, CrewAssignment, CrewAssignmentInput, CrewDates, ShiftedAppointment, ShiftedCrewVisit, ShiftedDelivery, ShiftedTrade, WorkCalendar } from '../api/types.ts'
import { endAfterWorkingDays, workingDaysBetween } from './workCalendar.ts'
import { formatDay, addDays } from './dateText.ts'

export type ShiftTarget = {
  visit: Pick<CrewAssignment, 'id' | 'caseId' | 'caseName'>
  dates: CrewDates
  crewName?: string
  edited?: CrewAssignmentInput
  changeOrderIds?: number[]
}

const oldestStart = '2000-01-01'

type Later = Pick<CrewAssignment, 'id' | 'startsOn' | 'endsOn' | 'doneAt' | 'reschedule'>

export function workdaysLater(calendar: WorkCalendar | undefined, from: string, to: string): number {
  return to > from ? workingDaysBetween(calendar, addDays(from, 1), to) : 0
}

export function laterVisitsWait(visits: Later[], moved: Pick<CrewAssignment, 'id' | 'startsOn'>, today: string): boolean {
  return visits.some((visit) => visit.id !== moved.id && visit.doneAt === null && visit.reschedule === null && visit.startsOn > moved.startsOn && visit.startsOn > today)
}

export function canShiftLater(visits: Later[], moved: Pick<CrewAssignment, 'id' | 'startsOn' | 'endsOn'>, dates: CrewDates, calendar: WorkCalendar | undefined, today: string): boolean {
  return dates.startsOn !== '' && workdaysLater(calendar, moved.endsOn, dates.endsOn || dates.startsOn) > 0 && laterVisitsWait(visits, moved, today)
}

export function endWithSameLength(calendar: WorkCalendar | undefined, { startsOn, endsOn }: CrewDates, movedTo: string): string {
  if (!startsOn || endsOn < startsOn || movedTo < oldestStart) {
    return endsOn
  }
  return endAfterWorkingDays(calendar, movedTo, workingDaysBetween(calendar, startsOn, endsOn))
}

export function runsInto<T extends Pick<Later, 'id' | 'startsOn' | 'doneAt'>>(visits: T[], moved: Pick<CrewAssignment, 'id' | 'startsOn' | 'endsOn'>, dates: CrewDates): T[] {
  return visits.filter((visit) => visit.id !== moved.id && visit.doneAt === null && visit.startsOn > moved.endsOn && visit.startsOn <= dates.endsOn && visit.startsOn > moved.startsOn)
}

export function tradeNowText({ trade, startsOn, endsOn, working }: ShiftedTrade): string {
  return working ? `那天${trade}還在施工，做到 ${formatDay(endsOn)}` : `${trade}改到 ${formatDay(startsOn)}才進場`
}

export function deliveryNowText({ daysEarly, now }: ShiftedDelivery): string {
  return daysEarly > 0 ? `${now.trade}改到 ${formatDay(now.startsOn)}進場，早到 ${daysEarly} 個工作天` : tradeNowText(now)
}

export function appointmentName({ startsOn, startsAt, title }: ShiftedAppointment): string {
  return `業主到場 ${[formatDay(startsOn), startsAt].filter(Boolean).join(' ')}：${title}`
}

export function deliveryName({ item, vendor, expectedOn }: Pick<ShiftedDelivery, 'item' | 'vendor' | 'expectedOn'>): string {
  return `${formatDay(expectedOn)}到貨：${[item, vendor].filter(Boolean).join('・')}`
}

export type CrewToTell = { key: string; who: string; visits: ShiftedCrewVisit[]; confirmed: boolean }

export function crewsToTell(visits: ShiftedCrewVisit[]): CrewToTell[] {
  const crews = new Map<string, ShiftedCrewVisit[]>()
  for (const visit of [...visits].sort((a, b) => a.startsOn.localeCompare(b.startsOn))) {
    const key = visit.crewName.trim() ? `crew-${visit.crewName.trim()}` : `visit-${visit.id}`
    crews.set(key, [...(crews.get(key) ?? []), visit])
  }
  return [...crews].map(([key, own]) => ({ key, who: own[0].crewName.trim() || `${own[0].trade}師傅`, visits: own, confirmed: own.every((visit) => visit.confirmedAt !== null) }))
}

export function withCurrentVisits(shifted: ShiftedCrewVisit[], current: CaseCrewAssignment[]): ShiftedCrewVisit[] {
  return shifted.flatMap((visit) => {
    const now = current.find((entry) => entry.id === visit.id)
    return now && now.doneAt === null ? [{ ...visit, ...now }] : []
  })
}
