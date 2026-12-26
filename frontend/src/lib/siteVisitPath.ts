export function siteVisitPath(caseId?: number): string {
  return caseId ? `/cases/${caseId}/site-visit` : '/site-visit'
}
