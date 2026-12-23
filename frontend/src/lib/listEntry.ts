import { siteViews, type SiteView } from './caseTabs.ts'
import { type ListKind, listPath } from './clientList.ts'

export type ListEntry = 'proposals' | SiteView

export function listPathFrom(kind: ListKind, caseId: number, from: ListEntry = 'proposals'): string {
  return `${listPath(kind, caseId)}${from === 'proposals' ? '' : `?from=${from}`}`
}

export function listEntry(from: string | null): ListEntry {
  return siteViews.find(({ key }) => key === from)?.key ?? 'proposals'
}
