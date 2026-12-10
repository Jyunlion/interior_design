export type LocalSiteLog = { logDate: string; summary: string; concealedWork: boolean; photoIds: number[]; savedAt: string }

function siteLogKey(caseId: number): string {
  return `siteLogDraft:${caseId}`
}

function isLocalSiteLog(value: unknown): value is LocalSiteLog {
  if (typeof value !== 'object' || value === null) {
    return false
  }
  const v = value as Record<string, unknown>
  return (
    typeof v.logDate === 'string' &&
    typeof v.summary === 'string' &&
    typeof v.concealedWork === 'boolean' &&
    typeof v.savedAt === 'string' &&
    Array.isArray(v.photoIds) &&
    v.photoIds.every((id) => typeof id === 'number')
  )
}

export function loadLocalSiteLog(caseId: number): LocalSiteLog | null {
  try {
    const raw = localStorage.getItem(siteLogKey(caseId))
    if (!raw) {
      return null
    }
    const parsed: unknown = JSON.parse(raw)
    return isLocalSiteLog(parsed) ? parsed : null
  } catch {
    return null
  }
}

export function saveLocalSiteLog(caseId: number, draft: Omit<LocalSiteLog, 'savedAt'>, now = new Date()): void {
  try {
    if (draft.summary.trim() === '' && draft.photoIds.length === 0) {
      localStorage.removeItem(siteLogKey(caseId))
      return
    }
    localStorage.setItem(siteLogKey(caseId), JSON.stringify({ ...draft, savedAt: now.toISOString() }))
  } catch {
    return
  }
}

export function clearLocalSiteLog(caseId: number): void {
  try {
    localStorage.removeItem(siteLogKey(caseId))
  } catch {
    return
  }
}
