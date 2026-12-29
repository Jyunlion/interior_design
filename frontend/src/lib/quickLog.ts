import type { PhotoCaptions, SiteLog, StopReason } from '../api/types.ts'

export const photoOnlySummary = '現場照片'

export type QuickNote = { summary: string; concealedWork: boolean; photoIds: number[]; crews?: string[]; captions?: PhotoCaptions; stopReason?: StopReason | ''; onlyMe?: boolean }

export function logOfDay(logs: SiteLog[], day: string, onlyMe = false): SiteLog | undefined {
  return logs.filter((log) => log.logDate === day && !log.fromIntake && Boolean(log.onlyMe) === onlyMe).sort((a, b) => b.id - a.id)[0]
}

export function joinsLog(log: SiteLog, sameDay: boolean): string {
  return `會加進${sameDay ? '今天' : '那天'}已有的日誌：「${log.summary.split('\n')[0]}」`
}

export function writtenCaptions(captions: PhotoCaptions, photoIds: number[]): PhotoCaptions {
  return Object.fromEntries(photoIds.filter((id) => captions[id]?.trim()).map((id) => [id, captions[id].trim()]))
}
