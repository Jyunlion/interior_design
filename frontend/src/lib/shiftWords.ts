import type { CrewShiftVisit, WorkCalendar } from '../api/types.ts'
import { workdaysLater } from './crewShift.ts'
import { crewCalendar, nextWorkingDay, workingDaysBetween } from './workCalendar.ts'

type Move = Pick<CrewShiftVisit, 'from' | 'to' | 'sundayWork'>

const counted = (days: number, more: string, fewer: string) => (days === 0 ? [] : [`${days > 0 ? more : fewer} ${Math.abs(days)} 個工作天`])

export function shiftWords(calendar: WorkCalendar | undefined, { from, to, sundayWork }: Move): string {
  const own = crewCalendar(calendar, sundayWork)
  const [before, after] = [from, to].map(({ startsOn }) => nextWorkingDay(own, startsOn))
  const later = workdaysLater(own, before, after) - workdaysLater(own, after, before)
  const longer = workingDaysBetween(own, to.startsOn, to.endsOn) - workingDaysBetween(own, from.startsOn, from.endsOn)
  return [...counted(later, '晚', '提早'), ...counted(longer, '多', '少')].join('、')
}

export function shiftReason(moved: Move & Pick<CrewShiftVisit, 'trade'>, calendar: WorkCalendar | undefined): string {
  return `${moved.trade}${shiftWords(calendar, moved) || '改日期'}，後面的工種一起順延`
}
