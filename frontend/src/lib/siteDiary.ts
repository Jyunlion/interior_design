import type { CrewAssignment, SiteLog } from '../api/types.ts'
import { photoOnlySummary } from './quickLog.ts'
import { crewLabel } from './schedule.ts'
import { isAutoStopSummary, stopReasonLabel } from './stopDays.ts'
import { formatDay } from './dateText.ts'

export type DiaryMonth = { key: string; logs: SiteLog[]; days: number; photos: number }

export function monthsOf(logs: SiteLog[]): DiaryMonth[] {
  const months = new Map<string, SiteLog[]>()
  for (const log of logs) {
    const key = log.logDate.slice(0, 7)
    months.set(key, [...(months.get(key) ?? []), log])
  }
  return [...months].map(([key, own]) => ({ key, logs: own, days: new Set(own.map(({ logDate }) => logDate)).size, photos: own.reduce((sum, { photoIds }) => sum + photoIds.length, 0) }))
}

export function monthTitle(key: string): string {
  return `${key.slice(0, 4)} 年 ${Number(key.slice(5, 7))} 月`
}

export function diaryText(log: SiteLog): string {
  return isAutoStopSummary(log) || (log.summary === photoOnlySummary && log.photoIds.length > 0) ? '' : log.summary
}

const countOfWorkers = /\d+ 人$/

export function crewOf(label: string): string {
  return label.replace(countOfWorkers, '')
}

function workersLabel(crew: CrewAssignment, workers: number): string {
  return `${crewLabel(crew)}${workers} 人`
}

export function crewsThere(log: SiteLog, schedule: CrewAssignment[]): string[] {
  return log.crews ?? schedule.flatMap((crew) => (crew.laborDays ?? []).filter(({ workOn, workers }) => workOn === log.logDate && workers > 0).map(({ workers }) => workersLabel(crew, workers)))
}

export function searchLogs(logs: SiteLog[], words: string, schedule: CrewAssignment[]): SiteLog[] {
  const wanted = words.trim().toLowerCase().split(/\s+/)
  return logs.filter((log) => {
    const text = [
      log.summary,
      log.logDate,
      formatDay(log.logDate),
      ...crewsThere(log, schedule),
      ...Object.values(log.captions ?? {}),
      log.concealedWork ? '隱蔽工程' : '',
      log.onlyMe ? '只給自己看' : '',
      log.stopReason ? `停工 ${stopReasonLabel(log.stopReason)}` : '',
    ]
      .join('\n')
      .toLowerCase()
    return wanted.every((word) => text.includes(word))
  })
}

export function nearestLog(logs: SiteLog[], day: string): SiteLog | undefined {
  return logs.find(({ logDate }) => logDate <= day) ?? logs.at(-1)
}
