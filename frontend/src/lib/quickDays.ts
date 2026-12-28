import { addDays } from './dateText.ts'
import type { CrewDates } from './crewReschedule.ts'
import { addWorkingDays, crewCalendar, nextWorkingDay, weekdayLabels, weekdayOf } from './workCalendar.ts'

export type QuickDay = { label: string; day: string }

const laterChoices = 3

function mondayAfter(day: string): string {
  return addDays(day, 7 - ((weekdayOf(day) + 6) % 7))
}

function isInWeekOf(day: string, monday: string): boolean {
  return day >= monday && day < addDays(monday, 7)
}

export function laterDays(crew: Pick<CrewDates, 'startsOn' | 'workCalendar' | 'sundayWork'>, today: string): string[] {
  const calendar = crewCalendar(crew.workCalendar, crew.sundayWork)
  const from = crew.startsOn < today ? today : nextWorkingDay(calendar, crew.startsOn)
  const days = Array.from({ length: laterChoices }, (_, index) => addWorkingDays(calendar, from, index + 1))
  const monday = mondayAfter(from)
  const first = nextWorkingDay(calendar, monday)
  return first > days[laterChoices - 1] && isInWeekOf(first, monday) ? [...days, first] : days
}

export function quickDays(days: string[], today: string): QuickDay[] {
  return days
    .map((day, index) => ({ day, label: index < laterChoices ? `晚 ${index + 1} 天` : `${isInWeekOf(day, mondayAfter(today)) ? '下週' : '隔週的週'}${weekdayLabels[weekdayOf(day)]}` }))
    .filter(({ day }) => day >= today)
}
