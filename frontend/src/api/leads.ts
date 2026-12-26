import { request } from './request.ts'
import type { LeadKind } from './types.ts'
import { leadPauseInput } from './pageInputs.ts'

const leadPaths: Record<LeadKind, { path: string; resume: string }> = {
  intake: { path: '/client-intakes', resume: 'resume' },
  case: { path: '/cases', resume: 'unarchive' },
}

export const leadApi = {
  pause: (kind: LeadKind, id: number, reason: string) => request<void>('POST', `${leadPaths[kind].path}/${id}/pause`, leadPauseInput({ reason })),
  resume: (kind: LeadKind, id: number) => request<void>('POST', `${leadPaths[kind].path}/${id}/${leadPaths[kind].resume}`),
}
