import type { ShiftNotice } from '../api/types.ts'
import { crewsToTell } from './crewShift.ts'

export const clientKey = 'client'
export const shiftNoticesFailed = '順延後還沒通知的名單沒載入完，可能沒列出來。'

export function leftToTell({ visits, finishChange, sent }: Pick<ShiftNotice, 'visits' | 'finishChange' | 'sent'>): number {
  const crews = crewsToTell(visits).filter(({ key, confirmed }) => !confirmed && !sent.includes(key)).length
  return crews + (finishChange && !sent.includes(clientKey) ? 1 : 0)
}

export function unfinishedNotices(notices: ShiftNotice[] | null): ShiftNotice[] {
  return (notices ?? []).filter((notice) => leftToTell(notice) > 0)
}
