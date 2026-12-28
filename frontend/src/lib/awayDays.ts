import type { DayRange } from '../api/types.ts'
import { addDays, formatDay, formatDayRange } from './dateText.ts'

export const daysAwayPath = '/studio/days-away'

export function awayOn<T extends DayRange>(periods: T[] | null | undefined, day: string): T | undefined {
  return Array.isArray(periods) ? periods.find(({ startsOn, endsOn }) => startsOn <= day && day <= endsOn) : undefined
}

export function awayToday(periods: DayRange[] | null, today: string): string {
  const now = awayOn(periods, today)
  if (now) {
    return now.endsOn === today ? '今天不在，明天回來' : `這幾天不在，${formatDay(addDays(now.endsOn, 1))}回來`
  }
  const next = awayOn(periods, addDays(today, 1))
  return next ? `明天起不在：${formatDayRange(next.startsOn, next.endsOn)}` : ''
}
