import { handbookChoicesInput, handbookIssueInput } from './pageInputs.ts'
import { request } from './request.ts'
import type { Handbook, HandbookChoicesInput } from './types.ts'

export const handbookApi = {
  get: (caseId: number) => request<Handbook>('GET', `/cases/${caseId}/handbook`),
  choose: (caseId: number, input: HandbookChoicesInput) => request<Handbook>('PUT', `/cases/${caseId}/handbook`, handbookChoicesInput(input)),
  issue: (caseId: number, content: string) => request<Handbook>('POST', `/cases/${caseId}/handbook/issue`, handbookIssueInput({ content })),
}
