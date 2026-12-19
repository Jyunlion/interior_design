import type { CrewNeighbor, ShareCrew } from '../api/types.ts'
import { daysBetween } from './todos.ts'
import { addDays } from './schedule.ts'
import { endAfterWorkingDays, workingDaysBetween } from './workCalendar.ts'

export const rescheduleReasons = ['前一個工地延誤', '天候（下雨）', '身體不適', '材料未到', '其他'] as const

const otherReason = '其他'
const separator = '：'

type Dates = Pick<ShareCrew, 'startsOn' | 'endsOn' | 'workCalendar'>

export function initialRescheduleStart(crew: Dates, today: string): string {
  return crew.startsOn < today ? today : crew.startsOn
}

export function proposedEnd(crew: Dates, startsOn: string, endsOn: string): string {
  if (endsOn) {
    return endsOn
  }
  const workDays = crew.workCalendar ? workingDaysBetween(crew.workCalendar, crew.startsOn, crew.endsOn) : 0
  if (workDays > 0) {
    return endAfterWorkingDays(crew.workCalendar, startsOn, workDays)
  }
  return addDays(startsOn, Math.max(0, daysBetween(crew.startsOn, crew.endsOn)))
}

export function isUnchanged(crew: Dates, startsOn: string, endsOn: string): boolean {
  return startsOn === crew.startsOn && proposedEnd(crew, startsOn, endsOn) === crew.endsOn
}

function shortDay(isoDate: string): string {
  const [, month, day] = isoDate.split('-').map(Number)
  return `${month}/${day}`
}

function shortRange(startsOn: string, endsOn: string): string {
  return startsOn === endsOn ? shortDay(startsOn) : `${shortDay(startsOn)}～${shortDay(endsOn)}`
}

function overlaps(a: Dates, b: Dates): boolean {
  return a.startsOn <= b.endsOn && b.startsOn <= a.endsOn
}

export function newOverlaps(crew: Pick<ShareCrew, 'startsOn' | 'endsOn' | 'neighbors' | 'workCalendar'>, startsOn: string, endsOn: string): CrewNeighbor[] {
  if (!startsOn) {
    return []
  }
  const proposed = { startsOn, endsOn: proposedEnd(crew, startsOn, endsOn) }
  return crew.neighbors
    .filter((neighbor) => neighbor.status !== 'done' && overlaps(neighbor, proposed) && !overlaps(neighbor, crew))
    .sort((a, b) => a.startsOn.localeCompare(b.startsOn))
}

export function overlapWarning(crew: Pick<ShareCrew, 'startsOn' | 'endsOn' | 'neighbors' | 'workCalendar'>, startsOn: string, endsOn: string): string {
  const clashes = newOverlaps(crew, startsOn, endsOn)
  if (clashes.length === 0) {
    return ''
  }
  const trades = clashes.map((neighbor) => `${neighbor.trade}（${shortDay(neighbor.startsOn)} 進場）`).join('、')
  return `改到 ${shortRange(startsOn, proposedEnd(crew, startsOn, endsOn))} 會和${trades}重疊，設計師會再跟你確認`
}

function reasonDetail(reason: string): string {
  const trimmed = reason.trimStart()
  for (const label of rescheduleReasons) {
    if (trimmed === label) {
      return ''
    }
    if (trimmed.startsWith(label + separator)) {
      return trimmed.slice(label.length + separator.length).trimStart()
    }
  }
  return trimmed
}

export function pickedReason(reason: string): string {
  const trimmed = reason.trimStart()
  return rescheduleReasons.find((label) => trimmed === label || trimmed.startsWith(label + separator)) ?? ''
}

export function applyReasonChip(reason: string, label: string): string {
  const detail = reasonDetail(reason)
  if (detail) {
    return `${label}${separator}${detail}`
  }
  return label === otherReason ? label + separator : label
}

export function missingReason(reason: string): boolean {
  const trimmed = reason.trim()
  return trimmed === '' || (pickedReason(trimmed) === otherReason && reasonDetail(trimmed) === '')
}
