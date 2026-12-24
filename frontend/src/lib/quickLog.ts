import type { SiteLog } from '../api/types.ts'

export const photoOnlySummary = '現場照片'

export type QuickNote = { summary: string; concealedWork: boolean; photoIds: number[] }

export function logOfDay(logs: SiteLog[], day: string): SiteLog | undefined {
  return logs.filter((log) => log.logDate === day && !log.fromIntake).sort((a, b) => b.id - a.id)[0]
}
