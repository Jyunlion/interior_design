import type { CrewAssignment, SiteLog } from '../api/types.ts'
import { formatPlanDay } from './plannedDates.ts'
import { addDays, formatDay, formatDayRange } from './schedule.ts'

type ReportCase = { name: string; clientName: string; finishOn?: string; acceptedAt?: string | null }

export const reportDays = 7

export function logsThisWeek(logs: SiteLog[], today: string): SiteLog[] {
  const from = addDays(today, 1 - reportDays)
  return logs
    .filter((log) => from <= log.logDate && log.logDate <= today)
    .sort((a, b) => a.logDate.localeCompare(b.logDate) || a.id - b.id)
}

export function comingUp(assignments: CrewAssignment[], today: string): CrewAssignment[] {
  const until = addDays(today, reportDays)
  return assignments
    .filter((a) => a.endsOn > today && a.startsOn <= until)
    .sort((a, b) => a.startsOn.localeCompare(b.startsOn) || a.id - b.id)
}

function logLine(log: SiteLog): string {
  const summary = log.summary
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .join('；')
  const concealed = log.concealedWork ? '（隱蔽工程已拍照留存）' : ''
  return `・${formatDay(log.logDate)} ${summary}${concealed}`
}

function assignmentLine(assignment: CrewAssignment, today: string): string {
  const startsOn = assignment.startsOn > today ? assignment.startsOn : addDays(today, 1)
  return `・${formatDayRange(startsOn, assignment.endsOn)} ${assignment.trade}`
}

export function weeklyReport(caseData: ReportCase, logs: SiteLog[], assignments: CrewAssignment[], today: string): string {
  const greeting = caseData.clientName ? `${caseData.clientName}您好` : '您好'
  const range = formatDayRange(addDays(today, 1 - reportDays), today)
  const lines = [`${greeting}，「${caseData.name}」本週（${range}）施工進度：`]
  const recent = logsThisWeek(logs, today)
  lines.push(...(recent.length > 0 ? recent.map(logLine) : ['・本週沒有施工']))
  const upcoming = comingUp(assignments, today)
  if (upcoming.length > 0) {
    lines.push('', '接下來一週預定：', ...upcoming.map((a) => assignmentLine(a, today)))
  }
  if (caseData.finishOn && !caseData.acceptedAt && today <= caseData.finishOn) {
    lines.push('', `預計 ${formatPlanDay(caseData.finishOn)} 完工。`)
  }
  lines.push('', '有問題隨時跟我說，謝謝！')
  return lines.join('\n')
}
