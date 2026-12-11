import type { Crew, CrewAssignment, CrewAssignmentInput } from '../api/types.ts'
import { formatDayRange } from './schedule.ts'

export function findCrew(crews: Crew[], name: string, trade: string): Crew | undefined {
  const wanted = name.trim()
  if (!wanted) {
    return undefined
  }
  const named = crews.filter((crew) => crew.name === wanted)
  return named.find((crew) => crew.trade === trade.trim()) ?? named[0]
}

export function crewAutofill(crews: Crew[], input: CrewAssignmentInput, name: string): Partial<CrewAssignmentInput> {
  const crew = findCrew(crews, name, input.trade)
  const patch: Partial<CrewAssignmentInput> = { crewName: name }
  if (!crew) {
    return patch
  }
  if (!input.trade.trim()) {
    patch.trade = crew.trade
  }
  if (!input.crewPhone.trim() && crew.phone) {
    patch.crewPhone = crew.phone
  }
  return patch
}

export function crewOptions(crews: Crew[], trade: string): Crew[] {
  const wanted = trade.trim()
  if (!wanted) {
    return crews
  }
  return [...crews.filter((crew) => crew.trade === wanted), ...crews.filter((crew) => crew.trade !== wanted)]
}

export function knownTrades(crews: Crew[]): string[] {
  return [...new Set(crews.map((crew) => crew.trade).filter(Boolean))]
}

export type Booking = { crewName: string; startsOn: string; endsOn: string }

export function bookingRange(booking: Booking): { from: string; to: string } | null {
  if (!booking.crewName.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(booking.startsOn)) {
    return null
  }
  const to = booking.endsOn && booking.endsOn >= booking.startsOn ? booking.endsOn : booking.startsOn
  return { from: booking.startsOn, to }
}

export function bookingConflicts(assignments: CrewAssignment[], booking: Booking, excludeId?: number): CrewAssignment[] {
  const range = bookingRange(booking)
  if (!range) {
    return []
  }
  const name = booking.crewName.trim()
  return assignments.filter(
    (assignment) => assignment.id !== excludeId && assignment.crewName.trim() === name && assignment.startsOn <= range.to && assignment.endsOn >= range.from,
  )
}

export function conflictNotice(name: string, conflicts: CrewAssignment[]): string {
  const places = conflicts.map((assignment) => `${assignment.caseName} ${formatDayRange(assignment.startsOn, assignment.endsOn)}`)
  return `${name.trim()}這段時間也排在：${places.join('、')}。確定師傅排得過來再送出。`
}

export function rescheduleConflictNotice(name: string, conflicts: CrewAssignment[]): string {
  const places = conflicts.map((assignment) => `${assignment.caseName} ${formatDayRange(assignment.startsOn, assignment.endsOn)}`)
  return `撞期：${name.trim()}新日期也排在 ${places.join('、')}。先跟師傅確認排得過來再採用。`
}
