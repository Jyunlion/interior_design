import { inspirationBatchInput, inspirationInput, inspirationPicksInput, inspirationTagsInput } from './pageInputs.ts'
import type {
  Inspiration,
  InspirationBatchInput,
  InspirationBatchResult,
  InspirationInput,
  InspirationLibrary,
  InspirationTagsInput,
  ProposalItemInput,
} from './types.ts'
import { request } from './request.ts'

export const inspirationsApi = {
  list: () => request<InspirationLibrary>('GET', '/inspirations'),
  add: (input: InspirationBatchInput) => request<InspirationBatchResult>('POST', '/inspirations', inspirationBatchInput(input)),
  update: (id: number, input: InspirationInput) => request<Inspiration>('PUT', `/inspirations/${id}`, inspirationInput(input)),
  remove: (id: number) => request<void>('DELETE', `/inspirations/${id}`),
  tag: (input: InspirationTagsInput) => request<InspirationLibrary>('POST', '/inspiration-tags', inspirationTagsInput(input)),
  toProposalItems: (caseId: number, ids: number[]) => request<ProposalItemInput[]>('POST', `/cases/${caseId}/proposal-items-from-inspirations`, inspirationPicksInput({ ids })),
  uploadPhoto: (file: File) => {
    const form = new FormData()
    form.append('photo', file)
    return request<{ id: number }>('POST', '/inspiration-photos', form)
  },
}

export function inspirationPhotoUrl(id: number): string {
  return `/api/inspiration-photos/${id}`
}
