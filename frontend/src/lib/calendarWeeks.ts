import { addDays } from './dateText.ts'
import { weekdayOf } from './workCalendar.ts'

const weeksShown = 5
const weeksTurned = 4

export function weekStart(isoDate: string): string {
  return addDays(isoDate, -weekdayOf(isoDate))
}

export function weeksFrom(first: string): string[][] {
  return Array.from({ length: weeksShown }, (_, week) => Array.from({ length: 7 }, (_, day) => addDays(first, week * 7 + day)))
}

export function turnWeeks(first: string, direction: 1 | -1): string {
  return addDays(first, direction * weeksTurned * 7)
}

export function weeksShowing(first: string, day: string): string {
  const inView = day >= first && day < addDays(first, weeksShown * 7)
  return inView ? first : weekStart(day)
}

export function monthsTitle(first: string): string {
  const [from, to] = [first, addDays(first, weeksShown * 7 - 1)].map((day) => Number(day.slice(5, 7)))
  return `${first.slice(0, 4)} 年 ${from} 月${from === to ? '' : `～${to} 月`}`
}

const daySteps: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7, PageUp: -weeksTurned * 7, PageDown: weeksTurned * 7 }

export function dayAfterKey(key: string, isoDate: string): string | null {
  if (key === 'Home') {
    return weekStart(isoDate)
  }
  if (key === 'End') {
    return addDays(weekStart(isoDate), 6)
  }
  return Object.hasOwn(daySteps, key) ? addDays(isoDate, daySteps[key]) : null
}
