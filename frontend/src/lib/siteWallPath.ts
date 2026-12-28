import type { SiteView } from './caseTabs.ts'

export function siteWallPath(caseId: number, from: SiteView): string {
  return `/cases/${caseId}/wall?from=${from}`
}
