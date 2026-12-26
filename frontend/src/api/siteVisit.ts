import type { SiteVisit } from './types.ts'
import { request } from './request.ts'

const lastSeen = new Map<number, SiteVisit>()

export const siteVisitApi = {
  get: async (caseId: number): Promise<SiteVisit> => {
    const visit = await request<SiteVisit>('GET', `/cases/${caseId}/site-visit`)
    lastSeen.set(caseId, visit)
    return visit
  },
}

export function seenSiteVisit(caseId: number, today: string): SiteVisit | null {
  const visit = lastSeen.get(caseId)
  return visit?.day === today ? visit : null
}
