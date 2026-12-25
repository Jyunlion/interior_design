import type { CaseSummary, CrewRescheduleAsk, UntoldCrewDates } from '../api/types.ts'
import { followUpDays } from './attention.ts'
import { crewLabel } from './drawingUpdates.ts'
import { addDays, formatDay, formatDayRange } from './schedule.ts'

function earlier(a: string, b: string): string {
  return a < b ? a : b
}

function dayToAct(first: string, second: string, today: string): string {
  const soonest = earlier(first, second)
  return soonest < today ? today : soonest
}

function askedDay(ask: CrewRescheduleAsk, today: string): string {
  return dayToAct(ask.startsOn, ask.wantsStartsOn, today)
}

function untoldDay(untold: UntoldCrewDates, today: string): string {
  return dayToAct(untold.startsOn, untold.knownStartsOn, today)
}

export function rescheduleAsks({ crewReschedules = [] }: CaseSummary, today: string): CrewRescheduleAsk[] {
  return [...crewReschedules].sort((a, b) => askedDay(a, today).localeCompare(askedDay(b, today)))
}

export function rescheduleDay(summary: CaseSummary, today: string): string | undefined {
  const [first] = rescheduleAsks(summary, today)
  return first && askedDay(first, today)
}

export function untoldDates({ crewDatesUntold = [] }: CaseSummary, today: string): UntoldCrewDates[] {
  return crewDatesUntold.filter((untold) => untoldDay(untold, today) <= addDays(today, followUpDays)).sort((a, b) => untoldDay(a, today).localeCompare(untoldDay(b, today)))
}

export function untoldDatesDay(summary: CaseSummary, today: string): string | undefined {
  const [first] = untoldDates(summary, today)
  return first && untoldDay(first, today)
}

function moreCrews(count: number): string {
  return count > 1 ? `（共 ${count} 組）` : ''
}

export function rescheduleText(asks: CrewRescheduleAsk[]): string {
  const [first] = asks
  const what = first.startsOn === first.wantsStartsOn ? `要改完工日：${formatDay(first.startsOn)}進場` : `要改期：${formatDay(first.startsOn)}想改到 ${formatDay(first.wantsStartsOn)}`
  return `${crewLabel(first)} ${what}${moreCrews(asks.length)}`
}

export function untoldText(untold: UntoldCrewDates[]): string {
  const [first] = untold
  const what = first.startsOn === first.knownStartsOn ? `改成 ${formatDayRange(first.startsOn, first.endsOn)}` : `${formatDay(first.knownStartsOn)}改到 ${formatDay(first.startsOn)}`
  return `還沒告訴${crewLabel(first)}：${what}${moreCrews(untold.length)}`
}

export function datesPending({ crewReschedules = [], crewDatesUntold = [] }: CaseSummary): ReadonlySet<number> {
  return new Set([...crewReschedules, ...crewDatesUntold].map(({ assignmentId }) => assignmentId))
}
