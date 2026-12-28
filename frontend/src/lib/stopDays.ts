import type { CrewAssignment, SiteLog, StopDay, StopDays, StopReason, WorkCalendar } from '../api/types.ts'
import { addWorkingDays } from './workCalendar.ts'

export const stopReasonChoices: { reason: StopReason; label: string }[] = [
  { reason: 'weather', label: '天候（下雨／颱風）' },
  { reason: 'client_change', label: '業主變更' },
  { reason: 'material', label: '缺料或等料' },
  { reason: 'other', label: '其他' },
]

const shortLabels: Record<StopReason, string> = {
  weather: '天候',
  client_change: '業主變更',
  material: '缺料',
  other: '其他',
}

export function isStopReason(value: unknown): value is StopReason {
  return stopReasonChoices.some((choice) => choice.reason === value)
}

export function stopReasonLabel(reason: StopReason): string {
  return shortLabels[reason]
}

export function stopCountsText(days: StopDay[]): string {
  return stopReasonChoices
    .map(({ reason }) => ({ reason, count: days.filter((day) => day.reason === reason).length }))
    .filter(({ count }) => count > 0)
    .map(({ reason, count }) => `${shortLabels[reason]} ${count}`)
    .join('、')
}

export function stopSummary(days: StopDay[]): string {
  if (days.length === 0) {
    return ''
  }
  return `停工 ${days.length} 天：${stopCountsText(days)}`
}

export function stopDaysSinceLastChange({ days, lastChangeOn }: StopDays): StopDay[] {
  return lastChangeOn ? days.filter((day) => day.date > lastChangeOn) : days
}

export function finishChangeSuggestion(stops: StopDays): string {
  const days = stopDaysSinceLastChange(stops)
  if (days.length === 0) {
    return ''
  }
  return `停工 ${days.length} 天（${stopCountsText(days)}）`
}

export function stopDaysCoveredByLastChange({ days, lastChangeOn }: StopDays): StopDay[] {
  return lastChangeOn ? days.filter((day) => day.date <= lastChangeOn) : []
}

export function stopSplitText(stops: StopDays): string {
  if (!stops.lastChangeOn || stops.days.length === 0) {
    return ''
  }
  const covered = stopDaysCoveredByLastChange(stops).length
  const fresh = stopDaysSinceLastChange(stops).length
  return `已計入上次調整 ${covered} 天／之後新增 ${fresh} 天`
}

export type StopFacts = { count: number; extendDays: number }

export const noStopFacts: StopFacts = { count: 0, extendDays: 0 }

export type StopAdjustment = { days: number; finishOn: string; reason: string }

export function stopAdjustment(stops: StopDays, finishOn: string, calendar?: WorkCalendar): StopAdjustment | null {
  const days = stopDaysSinceLastChange(stops).length
  if (!finishOn || days === 0) {
    return null
  }
  return { days, finishOn: addWorkingDays(calendar, finishOn, days), reason: finishChangeSuggestion(stops) }
}

export function isAutoStopSummary(log: Pick<SiteLog, 'summary' | 'stopReason'>): boolean {
  const reason = log.stopReason
  return reason ? [`停工（${shortLabels[reason]}）`, `今日停工（${shortLabels[reason]}）`].includes(log.summary.trim()) : false
}

export function stopDaysFromLogs(logs: Pick<SiteLog, 'logDate' | 'stopReason'>[]): StopDay[] {
  const byDate = new Map<string, StopReason>()
  const order = stopReasonChoices.map((choice) => choice.reason)
  for (const log of logs) {
    if (!log.stopReason) {
      continue
    }
    const current = byDate.get(log.logDate)
    if (!current || order.indexOf(log.stopReason) < order.indexOf(current)) {
      byDate.set(log.logDate, log.stopReason)
    }
  }
  return [...byDate].sort(([a], [b]) => a.localeCompare(b)).map(([date, reason]) => ({ date, reason }))
}

export type LaborReport = { trade: string; workers: number }

export function laborReportsOn(assignments: CrewAssignment[], isoDate: string): LaborReport[] {
  return assignments.flatMap((assignment) =>
    (assignment.laborDays ?? []).filter((day) => day.workOn === isoDate && day.workers > 0).map((day) => ({ trade: assignment.trade, workers: day.workers })),
  )
}

export function laborReportsText(reports: LaborReport[]): string {
  return reports.map((report) => `${report.trade} ${report.workers} 人`).join('、')
}
