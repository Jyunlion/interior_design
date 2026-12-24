import type { CrewDates, OffDay, WorkCalendar } from '../api/types.ts'
import { shortRange } from './crewDateChange.ts'
import { addDays } from './schedule.ts'
import { isWeekdayReason, offDaysBetween } from './workCalendar.ts'

const newYear = /除夕|春節|過年|小年夜|農曆年/
const namedReasons = 2
const madeUpDay = /(?<=.)(補假|放假|調整放假)$/

type OffRun = CrewDates & { reasons: string[] }

function runsOf(days: OffDay[]): OffRun[] {
  const runs: OffRun[] = []
  for (const { date, reason } of days) {
    const last = runs.at(-1)
    const reasons = isWeekdayReason(reason) ? [] : [reason]
    if (last && addDays(last.endsOn, 1) === date) {
      last.endsOn = date
      last.reasons.push(...reasons)
    } else {
      runs.push({ startsOn: date, endsOn: date, reasons })
    }
  }
  return runs
}

function runName(reasons: string[]): string {
  return reasons.some((reason) => newYear.test(reason)) ? '過年' : [...new Set(reasons.map((reason) => reason.replace(madeUpDay, '')))].slice(0, namedReasons).join('、')
}

export function skippedText(calendar: WorkCalendar | undefined, from: CrewDates, to: CrewDates): string {
  const crossed = runsOf(offDaysBetween(calendar, from.startsOn, to.endsOn)).filter(({ endsOn, reasons }) => reasons.length > 0 && endsOn > from.endsOn)
  return crossed.length > 0 ? `中間跳過${crossed.map((run) => `${runName(run.reasons)} ${shortRange(run)}`).join('、')}` : ''
}
