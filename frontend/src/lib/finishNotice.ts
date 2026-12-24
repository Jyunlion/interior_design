import type { Case, CrewAssignment, FinishChange } from '../api/types.ts'
import { clientGreeting } from './clientMessages.ts'
import { formatPlanDay } from './plannedDates.ts'
import { addDays, formatDay } from './schedule.ts'
import { workingDaysBetween } from './workCalendar.ts'

export const upcomingTradeLimit = 3

type NoticeCase = Pick<Case, 'name' | 'clientName' | 'workCalendar'>
type NoticeTrade = Pick<CrewAssignment, 'trade' | 'startsOn' | 'endsOn' | 'doneAt'>

export function latestFinishChange(changes: FinishChange[]): FinishChange | undefined {
  const last = changes[changes.length - 1]
  return last?.toOn ? last : undefined
}

export function upcomingTrades<T extends NoticeTrade>(assignments: T[], today: string): T[] {
  return assignments
    .filter((assignment) => !assignment.doneAt && assignment.endsOn >= today)
    .sort((a, b) => a.startsOn.localeCompare(b.startsOn) || a.endsOn.localeCompare(b.endsOn))
    .slice(0, upcomingTradeLimit)
}

function shiftText(caseData: NoticeCase, change: FinishChange): string {
  const later = change.toOn > change.fromOn
  const [from, to] = later ? [change.fromOn, change.toOn] : [change.toOn, change.fromOn]
  const days = workingDaysBetween(caseData.workCalendar, addDays(from, 1), to)
  const verb = later ? '改到' : '提前到'
  const amount = days > 0 ? `（${later ? '晚' : '提早'} ${days} 個工作天）` : ''
  return `${verb} ${formatPlanDay(change.toOn)}${amount}`
}

export function finishMoveText(caseData: NoticeCase, change: FinishChange): string {
  return change.fromOn ? `從 ${formatPlanDay(change.fromOn)} ${shiftText(caseData, change)}` : `改到 ${formatPlanDay(change.toOn)}`
}

export function finishDelayMessage(caseData: NoticeCase, change: FinishChange, assignments: NoticeTrade[], today: string): string {
  const head = `${clientGreeting(caseData)}，「${caseData.name}」預計完工${finishMoveText(caseData, change)}，原因：${change.reason.trim()}。`
  const trades = upcomingTrades(assignments, today)
  const next = trades.length > 0 ? `\n接下來：${trades.map((trade) => `${formatDay(trade.startsOn)} ${trade.trade}`).join('、')}。` : ''
  return `${head}${next}\n進度隨時看：`
}
