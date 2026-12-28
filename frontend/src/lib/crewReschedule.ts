import type { CrewNeighbor, ShareCrew } from '../api/types.ts'
import { monthDay, formatDay, addDays } from './dateText.ts'
import { daysBetween } from './todos.ts'
import { crewCalendar, datesBetween, endAfterWorkingDays, entersOn, nextWorkingDay, nobodyWorksBetween, offDayText, offReason, workingDaysBetween } from './workCalendar.ts'

export const rescheduleReasons = ['前一個工地延誤', '天候（下雨）', '身體不適', '材料未到', '其他'] as const

const otherReason = '其他'
const separator = '：'

export type CrewDates = Pick<ShareCrew, 'startsOn' | 'endsOn' | 'workCalendar' | 'sundayWork'>

function calendarOf(crew: CrewDates) {
  return crewCalendar(crew.workCalendar, crew.sundayWork)
}

export function initialRescheduleStart(crew: CrewDates, today: string): string {
  return crew.startsOn < today ? nextWorkingDay(calendarOf(crew), today) : crew.startsOn
}

const latestRescheduleDays = 365

export function latestReschedule(crew: CrewDates, today: string): string {
  return addDays(crew.endsOn > today ? crew.endsOn : today, latestRescheduleDays)
}

export function proposedEnd(crew: CrewDates, startsOn: string, endsOn: string): string {
  if (endsOn) {
    return endsOn
  }
  const calendar = calendarOf(crew)
  const firstDay = nextWorkingDay(calendar, startsOn)
  const workDays = calendar ? workingDaysBetween(calendar, crew.startsOn, crew.endsOn) : 0
  if (workDays > 0) {
    return endAfterWorkingDays(calendar, firstDay, workDays)
  }
  return addDays(firstDay, Math.max(0, daysBetween(crew.startsOn, crew.endsOn)))
}

function proposed(crew: CrewDates, startsOn: string, endsOn: string): { startsOn: string; endsOn: string } {
  const lastDay = proposedEnd(crew, startsOn, endsOn)
  return { startsOn: entersOn(calendarOf(crew), startsOn, lastDay), endsOn: lastDay }
}

export function isUnchanged(crew: CrewDates, startsOn: string, endsOn: string): boolean {
  const dates = proposed(crew, startsOn, endsOn)
  return dates.startsOn === crew.startsOn && dates.endsOn === crew.endsOn
}

export function nobodyWorks(crew: CrewDates, startsOn: string, endsOn: string): boolean {
  return Boolean(startsOn) && nobodyWorksBetween(calendarOf(crew), startsOn, proposedEnd(crew, startsOn, endsOn))
}

export function workableDates(crew: CrewDates, picked: { startsOn: string; endsOn: string }): { startsOn: string; endsOn: string } | null {
  if (!nobodyWorks(crew, picked.startsOn, picked.endsOn)) {
    return null
  }
  const startsOn = nextWorkingDay(calendarOf(crew), picked.startsOn)
  return { startsOn, endsOn: proposedEnd(crew, startsOn, '') }
}

export type WorkableDay = { text: string; day: string }

export function nextWorkable(crew: CrewDates, picked: string, action: '進場' | '施工'): WorkableDay | null {
  const calendar = calendarOf(crew)
  const day = picked && nextWorkingDay(calendar, picked)
  return day && day !== picked ? { text: `${offDayText({ date: picked, reason: offReason(calendar, picked) })}不能施工，最近可以${action}的是 ${formatDay(day)}。`, day } : null
}

function shortRange(startsOn: string, endsOn: string): string {
  return startsOn === endsOn ? monthDay(startsOn) : `${monthDay(startsOn)}～${monthDay(endsOn)}`
}

function worksTogether(crew: CrewDates, own: { startsOn: string; endsOn: string }, neighbor: CrewNeighbor): boolean {
  const theirs = crewCalendar(crew.workCalendar, neighbor.sundayWork)
  const from = own.startsOn > neighbor.startsOn ? own.startsOn : neighbor.startsOn
  const to = own.endsOn < neighbor.endsOn ? own.endsOn : neighbor.endsOn
  return datesBetween(from, to).some((day) => !offReason(calendarOf(crew), day) && !offReason(theirs, day))
}

export function newOverlaps(crew: CrewDates & Pick<ShareCrew, 'neighbors'>, startsOn: string, endsOn: string): CrewNeighbor[] {
  if (!startsOn) {
    return []
  }
  const dates = proposed(crew, startsOn, endsOn)
  return crew.neighbors
    .filter((neighbor) => neighbor.status !== 'done' && worksTogether(crew, dates, neighbor) && !worksTogether(crew, crew, neighbor))
    .sort((a, b) => a.startsOn.localeCompare(b.startsOn))
}

export function overlapWarning(crew: CrewDates & Pick<ShareCrew, 'neighbors'>, startsOn: string, endsOn: string): string {
  const clashes = newOverlaps(crew, startsOn, endsOn)
  if (clashes.length === 0) {
    return ''
  }
  const trades = clashes.map((neighbor) => `${neighbor.trade}（${monthDay(neighbor.startsOn)} 進場）`).join('、')
  const dates = proposed(crew, startsOn, endsOn)
  return `改到 ${shortRange(dates.startsOn, dates.endsOn)} 會和${trades}重疊，設計師會再跟你確認`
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
