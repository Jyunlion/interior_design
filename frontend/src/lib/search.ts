import type { SearchHit, SearchKind } from '../api/types.ts'

export const searchKindLabels: Record<SearchKind, string> = {
  case: '案件',
  site_log: '施工日誌',
  change_order: '變更單',
  todo: '待辦',
  meeting: '會議紀錄',
  client_request: '業主需求',
  punch: '驗收缺失',
  repair: '報修',
  crew: '師傅',
}

export function searchHitPath(kind: SearchKind, hit: SearchHit): string {
  switch (kind) {
    case 'case':
      return `/cases/${hit.id}`
    case 'site_log':
      return `/cases/${hit.caseId}/site-logs/${hit.id}/edit`
    case 'change_order':
      return `/change-orders/${hit.id}`
    case 'todo':
      return `/cases/${hit.caseId}`
    case 'meeting':
      return `/cases/${hit.caseId}?tab=meetings`
    case 'client_request':
      return `/cases/${hit.caseId}?tab=changes`
    case 'punch':
    case 'repair':
      return `/cases/${hit.caseId}?tab=punch`
    case 'crew':
      return `/crews/${hit.id}`
  }
}

export type HighlightPart = { text: string; match: boolean }

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

export function highlightParts(text: string, terms: string[]): HighlightPart[] {
  const needles = terms.filter(Boolean).sort((a, b) => b.length - a.length).map(escapeRegExp)
  if (needles.length === 0 || !text) {
    return text ? [{ text, match: false }] : []
  }
  const pattern = new RegExp(`(${needles.join('|')})`, 'gi')
  return text
    .split(pattern)
    .filter(Boolean)
    .map((part) => ({ text: part, match: needles.some((needle) => new RegExp(`^${needle}$`, 'i').test(part)) }))
}

export function searchTerms(query: string): string[] {
  return query.trim().split(/\s+/).filter(Boolean)
}
