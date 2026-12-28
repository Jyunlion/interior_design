import { quickApi } from '../api/quick.ts'
import { siteLogsApi } from '../api/siteLogs.ts'
import type { SiteLog } from '../api/types.ts'
import type { LogSite } from './wrapUp.ts'

export type Settled = { text: string; undo?: () => Promise<unknown> }

function backToLog({ id, logDate, summary, concealedWork, photoIds, stopReason, crews = [], captions }: SiteLog): Promise<unknown> {
  return siteLogsApi.updateSiteLog(id, { logDate, summary, concealedWork, photoIds, stopReason: stopReason ?? '', crews, ...(captions && { captions }) })
}

export async function recordInLog({ caseId, caseName, day, crews, log }: LogSite, key: string, summary: string, photoIds: number[]): Promise<Settled> {
  const { id, addedToLog } = await quickApi.record(caseId, { key, siteLog: { logDate: day, summary, concealedWork: false, photoIds, stopReason: '', ...(crews.length > 0 && { crews }) }, expense: null, todo: null, punchItem: null })
  const photos = photoIds.length > 0 ? `，${photoIds.length} 張照片` : ''
  const text = summary ? `${caseName}的日誌寫好了${photos}` : `${caseName}的日誌放進 ${photoIds.length} 張照片`
  const undo = addedToLog ? log?.id === id && (() => backToLog(log)) : () => siteLogsApi.deleteSiteLog(id)
  return { text, ...(undo && { undo }) }
}
