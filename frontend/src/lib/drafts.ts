export type SiteLogDraft = { logDate: string; summary: string; digestId: number }

export type ChangeOrderDraft = { title: string; reason: string }

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

export function readSiteLogDraft(state: unknown): SiteLogDraft | null {
  if (isRecord(state) && typeof state.logDate === 'string' && typeof state.summary === 'string' && typeof state.digestId === 'number') {
    return { logDate: state.logDate, summary: state.summary, digestId: state.digestId }
  }
  return null
}

export function readChangeOrderDraft(state: unknown): ChangeOrderDraft | null {
  if (isRecord(state) && typeof state.title === 'string' && typeof state.reason === 'string') {
    return { title: state.title, reason: state.reason }
  }
  return null
}
