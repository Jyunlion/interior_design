import type { FinishChange, ShiftedAppointment, ShiftedCrewVisit, ShiftedDelivery } from '../api/types.ts'
import { crewsToTell } from './crewShift.ts'
import { clear, load, store } from './localDrafts.ts'

export type ShiftNotice = {
  caseId: number
  caseName: string
  key: string
  savedAt: number
  visits: ShiftedCrewVisit[]
  finishChange: FinishChange | null
  appointments: ShiftedAppointment[]
  deliveries: ShiftedDelivery[]
  sent: string[]
  reason?: string
  late?: boolean
}

export const clientKey = 'client'

const keyPrefix = 'crewShift:'
const keptMs = 7 * 24 * 60 * 60 * 1000

export function keepShiftNotice(notice: ShiftNotice): void {
  store(keyPrefix + notice.caseId, notice)
}

export function forgetShiftNotice(caseId: number): void {
  clear(keyPrefix + caseId)
}

function readNotice(key: string): ShiftNotice | null {
  const notice = load<ShiftNotice>(key, (value) => typeof value.caseId === 'number' && typeof value.savedAt === 'number' && Array.isArray(value.visits) && Array.isArray(value.sent))
  if (notice && Date.now() - notice.savedAt < keptMs) {
    return notice
  }
  clear(key)
  return null
}

export function keptShiftNotices(caseId?: number): ShiftNotice[] {
  try {
    return Object.keys(localStorage)
      .filter((key) => (caseId === undefined ? key.startsWith(keyPrefix) : key === keyPrefix + caseId))
      .flatMap((key) => readNotice(key) ?? [])
      .filter((notice) => leftToTell(notice) > 0)
  } catch {
    return []
  }
}

export function leftToTell({ visits, finishChange, sent }: Pick<ShiftNotice, 'visits' | 'finishChange' | 'sent'>): number {
  const crews = crewsToTell(visits).filter(({ key, confirmed }) => !confirmed && !sent.includes(key)).length
  return crews + (finishChange && !sent.includes(clientKey) ? 1 : 0)
}
