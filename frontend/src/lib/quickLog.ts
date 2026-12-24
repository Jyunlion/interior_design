import type { SiteLog, SiteLogInput } from '../api/types.ts'
import { appendLines } from './schedule.ts'

export const photoOnlySummary = '現場照片'

export type QuickNote = { summary: string; concealedWork: boolean; photoIds: number[] }

export function logOfDay(logs: SiteLog[], day: string): SiteLog | undefined {
  return logs.filter((log) => log.logDate === day && !log.fromIntake).sort((a, b) => b.id - a.id)[0]
}

function linesOf(text: string): string[] {
  return text.split('\n').map((line) => line.trimEnd()).filter((line) => line.trim() !== '')
}

export function newLog(day: string, note: QuickNote): SiteLogInput {
  return { ...note, logDate: day, summary: note.summary.trim() || photoOnlySummary, stopReason: '' }
}

export function addedToLog(log: SiteLog, note: QuickNote): SiteLogInput {
  const lines = linesOf(note.summary)
  const before = log.summary.trim() === photoOnlySummary && lines.length > 0 ? '' : log.summary
  return {
    logDate: log.logDate,
    summary: appendLines(before, lines),
    concealedWork: log.concealedWork || note.concealedWork,
    photoIds: [...log.photoIds, ...note.photoIds.filter((id) => !log.photoIds.includes(id))],
    stopReason: log.stopReason ?? '',
  }
}
