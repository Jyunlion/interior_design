import type { DayRange } from '../api/types.ts'
import { daysBetween } from './todos.ts'

export type DayRangeProblem = { field: keyof DayRange; error: string }

export function dayRangeProblem({ startsOn, endsOn }: DayRange, maxDays: number, words: { start: string; end: string; tooLong: string }): DayRangeProblem | null {
  if (!startsOn) {
    return { field: 'startsOn', error: words.start }
  }
  if (!endsOn) {
    return { field: 'endsOn', error: words.end }
  }
  if (endsOn < startsOn) {
    return { field: 'endsOn', error: '結束日不能早於開始日' }
  }
  return daysBetween(startsOn, endsOn) >= maxDays ? { field: 'endsOn', error: words.tooLong } : null
}
