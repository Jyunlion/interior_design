import type { Crew, CrewAssignment, CrewAssignmentInput, CrewContact, CrewContactAssignment } from '../api/types.ts'
import { formatDay, formatDayRange } from './schedule.ts'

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

export const noTradeLabel = '未分類'

export function parseTrades(text: string): string[] {
  return [...new Set(text.split(/[、,，/／\s]+/).map((trade) => trade.trim()).filter(Boolean))]
}

export function telHref(phone: string): string {
  return `tel:${phone.replace(/[^\d+]/g, '')}`
}

export type TradeGroup = { trade: string; contacts: CrewContact[] }

export function contactsByTrade(contacts: CrewContact[]): TradeGroup[] {
  const groups = new Map<string, CrewContact[]>()
  for (const contact of contacts) {
    const trades = contact.trades.length > 0 ? contact.trades : [noTradeLabel]
    for (const trade of trades) {
      groups.set(trade, [...(groups.get(trade) ?? []), contact])
    }
  }
  const sorted = [...groups.entries()].map(([trade, list]) => ({ trade, contacts: list }))
  return [...sorted.filter((group) => group.trade !== noTradeLabel), ...sorted.filter((group) => group.trade === noTradeLabel)]
}

export function matchesContact(contact: CrewContact, query: string): boolean {
  const wanted = query.trim().toLowerCase()
  if (!wanted) {
    return true
  }
  const digits = wanted.replace(/\D/g, '')
  return (
    [contact.name, contact.lineId, contact.note, ...contact.trades].some((text) => text.toLowerCase().includes(wanted)) ||
    (digits.length >= 3 && contact.phone.replace(/\D/g, '').includes(digits))
  )
}

export function directoryCrews(contacts: CrewContact[]): Crew[] {
  return contacts.flatMap((contact) =>
    (contact.trades.length > 0 ? contact.trades : ['']).map((trade) => ({ name: contact.name, trade, phone: contact.phone, lastSeen: contact.lastWorkedOn })),
  )
}

export function mergeCrews(directory: Crew[], past: Crew[]): Crew[] {
  const listed = new Set(directory.map((crew) => crew.name))
  return [...directory, ...past.filter((crew) => !listed.has(crew.name))]
}

export function contactPatch(input: CrewAssignmentInput, contact: CrewContact, trade: string): Partial<CrewAssignmentInput> {
  const patch: Partial<CrewAssignmentInput> = { crewName: contact.name, crewPhone: contact.phone }
  if (trade && trade !== noTradeLabel) {
    patch.trade = trade
  } else if (!input.trade.trim() && contact.trades.length > 0) {
    patch.trade = contact.trades[0]
  }
  return patch
}

export function pastDay(isoDate: string, today: string): string {
  if (isoDate.slice(0, 4) === today.slice(0, 4)) {
    return formatDay(isoDate)
  }
  const [year, month, day] = isoDate.split('-').map(Number)
  return `${year}/${month}/${day}`
}

export function pastDayRange(startsOn: string, endsOn: string, today: string): string {
  return startsOn === endsOn ? pastDay(startsOn, today) : `${pastDay(startsOn, today)}～${pastDay(endsOn, today)}`
}

export function assignmentState(assignment: CrewContactAssignment, today: string): 'done' | 'scheduled' | 'unreported' {
  if (assignment.doneAt) {
    return 'done'
  }
  return assignment.endsOn >= today ? 'scheduled' : 'unreported'
}
