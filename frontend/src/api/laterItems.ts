import { laterItemInput, laterItemsInput } from './inputs.ts'
import type { LaterItems, LaterItemsInput } from './types.ts'
import { request } from './request.ts'

export const laterItemsApi = {
  list: (caseId: number) => request<LaterItems>('GET', `/cases/${caseId}/later-items`),
  postpone: (caseId: number, input: LaterItemsInput) => request<LaterItems>('POST', `/cases/${caseId}/later-items`, laterItemsInput({ ...input, items: input.items.map(laterItemInput) })),
  drop: (caseId: number, key: string) => request<LaterItems>('DELETE', `/cases/${caseId}/later-items/${encodeURIComponent(key)}`),
}
