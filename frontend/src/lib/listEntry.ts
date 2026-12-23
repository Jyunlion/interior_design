import { siteViews, type SiteView } from './caseTabs.ts'
import { agendaPath } from './agendaPath.ts'
import { type ListKind, listPath } from './clientList.ts'

export type ListEntry = 'proposals' | SiteView

function listEntry(from: string | null): ListEntry {
  return siteViews.find(({ key }) => key === from)?.key ?? 'proposals'
}

export function finalPath(caseId: number, from: ListEntry = 'proposals'): string {
  return `/cases/${caseId}/final${from === 'proposals' ? '' : `?from=${from}`}`
}

export function finalEntry(params: URLSearchParams): ListEntry {
  return listEntry(params.get('from'))
}

export function listFromFinal(kind: ListKind, caseId: number, from: ListEntry): string {
  return `${listPath(kind, caseId)}?from=${from}&via=final`
}

export function listBackPath(params: URLSearchParams, caseId: number): string {
  if (params.get('via') === 'agenda') {
    return agendaPath(caseId)
  }
  const from = finalEntry(params)
  return params.get('via') === 'final' ? finalPath(caseId, from) : `/cases/${caseId}?tab=${from}`
}
