import { designViews, siteViews, type DesignView, type SiteView } from './caseTabs.ts'
import { agendaRecordPath, openedFromAgenda } from './agendaPath.ts'
import { spaceBackPath } from './spacePaths.ts'
import type { ListKind } from './casePlaces.ts'
import { listPath } from './casePlaces.ts'
import { quoteBackPath } from './quoteLinks.ts'

export type ListEntry = DesignView | SiteView

const entries: readonly { key: ListEntry }[] = [...designViews, ...siteViews]

function listEntry(from: string | null): ListEntry {
  return entries.find(({ key }) => key === from)?.key ?? 'design'
}

export function finalPath(caseId: number, from: ListEntry = 'design'): string {
  return `/cases/${caseId}/final${from === 'design' ? '' : `?from=${from}`}`
}

export function finalEntry(params: URLSearchParams): ListEntry {
  return listEntry(params.get('from'))
}

export function listFromFinal(kind: ListKind, caseId: number, from: ListEntry): string {
  return `${listPath(kind, caseId)}?from=${from}&via=final`
}

export function listBackPath(params: URLSearchParams, caseId: number): string {
  if (openedFromAgenda(params)) {
    return agendaRecordPath(caseId)
  }
  const space = spaceBackPath(params, caseId)
  if (space) {
    return space
  }
  const quote = quoteBackPath(params, caseId)
  if (quote) {
    return quote
  }
  const from = finalEntry(params)
  return params.get('via') === 'final' ? finalPath(caseId, from) : `/cases/${caseId}?tab=${from}`
}
