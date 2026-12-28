import type { SiteWallDesk, SiteWallLink } from './types.ts'
import { request } from './request.ts'

export const siteWallApi = {
  get: (caseId: number) => request<SiteWallDesk>('GET', `/cases/${caseId}/site-wall`),
  createLink: (caseId: number) => request<SiteWallLink>('POST', `/cases/${caseId}/site-wall-link`),
  renewLink: (caseId: number) => request<SiteWallLink>('POST', `/cases/${caseId}/site-wall-link/renew`),
  stopLink: (caseId: number) => request<SiteWallLink>('DELETE', `/cases/${caseId}/site-wall-link`),
}

export async function openSiteWall(caseId: number): Promise<SiteWallDesk> {
  const desk = await siteWallApi.get(caseId)
  const needsLink = !desk.link.token && !desk.link.stopped && !desk.case.acceptedAt && !desk.case.archivedAt
  return needsLink ? { ...desk, link: await siteWallApi.createLink(caseId) } : desk
}
