import type { CrewAssignment, CrewDates } from '../api/types.ts'
import { coverHoldLine } from './coverHolds.ts'
import { monthDay } from './dateText.ts'
import { formatShortDateTime } from './format.ts'
import { crewGreeting } from './greeting.ts'
import { tradeHeading } from './items.ts'
import { formatDayRange } from './schedule.ts'

export function shortRange({ startsOn, endsOn }: CrewDates): string {
  return startsOn === endsOn ? monthDay(startsOn) : `${monthDay(startsOn)}～${monthDay(endsOn)}`
}

export function sameDates(a: CrewDates, b: CrewDates): boolean {
  return a.startsOn === b.startsOn && a.endsOn === b.endsOn
}

export function crewDateChangeText(known: CrewDates, current: CrewDates, confirmable = true): string {
  const request = confirmable ? '，請重新確認' : ''
  return sameDates(known, current) ? `日期改回您確認過的 ${shortRange(current)}${request}` : `日期改了：原本 ${shortRange(known)}，改成 ${shortRange(current)}${request}`
}

export function datesMovedText(current: CrewDates, before?: CrewDates): string {
  const dates = formatDayRange(current.startsOn, current.endsOn)
  if (!before) {
    return `進場日期是 ${dates}`
  }
  return sameDates(before, current) ? `進場日期改回原本的 ${dates}` : `進場日期改了：原本 ${formatDayRange(before.startsOn, before.endsOn)}，改成 ${dates}`
}

export function crewDateChangeMessage(assignment: CrewAssignment, before: CrewDates | undefined, link: string, alsoChanged = coverHoldLine(assignment.coverHolds), payLine = ''): string {
  return [
    `${crewGreeting(assignment.crewName, '師傅您好')}，「${assignment.caseName}」${tradeHeading(assignment.trade)}${datesMovedText(assignment, before)}。`,
    alsoChanged,
    payLine,
    `麻煩按連結${before ? '重新' : ''}確認：${link}`,
  ]
    .filter(Boolean)
    .join('\n')
}

export function crewDatesSeenLabel(assignment: Pick<CrewAssignment, 'dateChange' | 'datesSeenAt' | 'startsOn' | 'endsOn'>, linkOpened: boolean): string {
  if (assignment.datesSeenAt === null && assignment.dateChange) {
    return `日期改成 ${shortRange(assignment)}，師傅還沒看過新日期`
  }
  if (assignment.datesSeenAt === null && linkOpened) {
    return `師傅還沒看過 ${shortRange(assignment)} 這個日期`
  }
  return assignment.dateChange && assignment.datesSeenAt ? `師傅 ${formatShortDateTime(assignment.datesSeenAt)} 看過新日期，還沒確認進場` : ''
}
