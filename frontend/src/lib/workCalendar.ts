import type { OffDay, WorkCalendar } from '../api/types.ts'
import { formatDay, addDays } from './dateText.ts'

export const weekdayLabels = ['日', '一', '二', '三', '四', '五', '六']

const maxSearchDays = 3660

export function weekdayOf(isoDate: string): number {
  const [year, month, day] = isoDate.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay()
}

export function offReason(calendar: WorkCalendar | undefined, isoDate: string): string {
  if (!calendar) {
    return ''
  }
  const listed = calendar.offDates.find((day) => day.date === isoDate)
  if (listed) {
    return listed.reason
  }
  const weekday = weekdayOf(isoDate)
  return calendar.offWeekdays.includes(weekday) ? `週${weekdayLabels[weekday]}` : ''
}

export function crewCalendar(calendar: WorkCalendar | undefined, sundayWork = false, coveredDays: OffDay[] = []): WorkCalendar | undefined {
  if (!calendar || (!sundayWork && coveredDays.length === 0)) {
    return calendar
  }
  return { offWeekdays: sundayWork ? calendar.offWeekdays.filter((weekday) => weekday !== 0) : calendar.offWeekdays, offDates: [...calendar.offDates, ...coveredDays] }
}

function allOff(calendar: WorkCalendar | undefined): boolean {
  return !calendar || calendar.offWeekdays.length >= 7
}

export function addWorkingDays(calendar: WorkCalendar | undefined, from: string, days: number): string {
  if (allOff(calendar)) {
    return addDays(from, days)
  }
  let day = from
  for (let counted = 0, step = 0; counted < days && step < maxSearchDays; step++) {
    day = addDays(day, 1)
    if (!offReason(calendar, day)) {
      counted++
    }
  }
  return day
}

export function nextWorkingDay(calendar: WorkCalendar | undefined, from: string): string {
  if (allOff(calendar) || !offReason(calendar, from)) {
    return from
  }
  return addWorkingDays(calendar, from, 1)
}

export function datesBetween(start: string, end: string): string[] {
  const dates: string[] = []
  if (!start || !end) {
    return dates
  }
  for (let day = start; day <= end && dates.length < maxSearchDays; day = addDays(day, 1)) {
    dates.push(day)
  }
  return dates
}

export function workingDaysBetween(calendar: WorkCalendar | undefined, start: string, end: string): number {
  return datesBetween(start, end).filter((day) => !offReason(calendar, day)).length
}

export function nobodyWorksBetween(calendar: WorkCalendar | undefined, start: string, end: string): boolean {
  return !allOff(calendar) && workingDaysBetween(calendar, start, end) === 0
}

export function entersOn(calendar: WorkCalendar | undefined, startsOn: string, endsOn: string): string {
  return datesBetween(startsOn, endsOn).find((day) => !offReason(calendar, day)) ?? startsOn
}

export function shiftLater(calendar: WorkCalendar | undefined, date: string, movedFrom: string, movedTo: string): string {
  const passed = datesBetween(movedFrom, movedTo).slice(1)
  const days = allOff(calendar) ? passed : passed.filter((day) => !offReason(calendar, day))
  return addWorkingDays(calendar, date, days.length)
}

export function offDaysBetween(calendar: WorkCalendar | undefined, start: string, end: string): OffDay[] {
  return datesBetween(start, end)
    .map((date) => ({ date, reason: offReason(calendar, date) }))
    .filter((day) => day.reason)
}

export function endAfterWorkingDays(calendar: WorkCalendar | undefined, start: string, days: number): string {
  if (days <= 1) {
    return start
  }
  if (allOff(calendar)) {
    return addDays(start, days - 1)
  }
  let day = start
  let counted = offReason(calendar, start) ? 0 : 1
  for (let step = 0; counted < days && step < maxSearchDays; step++) {
    day = addDays(day, 1)
    if (!offReason(calendar, day)) {
      counted++
    }
  }
  return day
}

export function isWeekdayReason(reason: string): boolean {
  return reason.length === 2 && reason.startsWith('週') && weekdayLabels.includes(reason[1])
}

export function offDayText(day: OffDay): string {
  return isWeekdayReason(day.reason) ? formatDay(day.date) : `${formatDay(day.date)}${day.reason}`
}

export function offDaysText(days: OffDay[], limit = 6): string {
  const shown = days.slice(0, limit).map(offDayText)
  const more = days.length > limit ? `等 ${days.length} 天` : ''
  return shown.join('、') + more
}

export function rangeOffDaysText(calendar: WorkCalendar | undefined, startsOn: string, endsOn: string): string {
  if (!calendar || !startsOn) {
    return ''
  }
  const days = offDaysBetween(calendar, startsOn, endsOn && endsOn >= startsOn ? endsOn : startsOn)
  return days.length > 0 ? `這段期間有不能施工的日子：${offDaysText(days)}` : ''
}

export function shiftedEntryText(calendar: WorkCalendar | undefined, startsOn: string, endsOn: string, sundayWork: boolean): string {
  const crew = crewCalendar(calendar, sundayWork)
  const lastDay = endsOn >= startsOn ? endsOn : startsOn
  if (nobodyWorksBetween(crew, startsOn, lastDay)) {
    return `這樣排沒有一天能施工，最近可以施工的是 ${formatDay(nextWorkingDay(crew, startsOn))}。`
  }
  const first = entersOn(crew, startsOn, lastDay)
  return first !== startsOn ? `${formatDay(startsOn)}不能施工，師傅和業主看到的進場日會是 ${formatDay(first)}。` : ''
}

export function workingDaysHint(calendar: WorkCalendar | undefined, startsOn: string, endsOn: string): string {
  if (!calendar || !startsOn || !endsOn || endsOn < startsOn) {
    return ''
  }
  return `共 ${workingDaysBetween(calendar, startsOn, endsOn)} 個可施工日`
}
