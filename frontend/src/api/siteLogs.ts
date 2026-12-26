import type { LineDigest, LineImportResult, LineMessage, SiteLog, SiteLogInput, SiteLogPhrase, SiteLogPhraseInput } from './types.ts'
import { request } from './request.ts'
import { siteLogPhraseInput } from './pageInputs.ts'

export const siteLogsApi = {
  createSiteLog: (caseId: number, input: SiteLogInput) => request<SiteLog>('POST', `/cases/${caseId}/site-logs`, input),
  updateSiteLog: (id: number, input: SiteLogInput) => request<SiteLog>('PUT', `/site-logs/${id}`, input),
  deleteSiteLog: (id: number) => request<void>('DELETE', `/site-logs/${id}`),
  listSiteLogPhrases: () => request<SiteLogPhrase[]>('GET', '/site-log-phrases'),
  createSiteLogPhrase: (input: SiteLogPhraseInput) => request<SiteLogPhrase>('POST', '/site-log-phrases', siteLogPhraseInput(input)),
  deleteSiteLogPhrase: (id: number) => request<void>('DELETE', `/site-log-phrases/${id}`),
  importLine: (caseId: number, chatName: string, text: string) =>
    request<LineImportResult>('POST', `/cases/${caseId}/line-imports`, { chatName, text }),
  listLineMessages: (caseId: number, date: string) =>
    request<LineMessage[]>('GET', `/cases/${caseId}/line-days/${date}/messages`),
  generateDigest: (caseId: number, date: string) => request<LineDigest>('POST', `/cases/${caseId}/line-days/${date}/digest`),
  saveDigestAsSiteLog: (digestId: number, input: SiteLogInput) =>
    request<SiteLog>('POST', `/line-digests/${digestId}/site-log`, input),
}
