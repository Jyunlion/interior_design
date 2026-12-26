import { inspirationFromPhotoInput } from './inputs.ts'
import type { CaseInspirationPhoto, SavedInspiration } from './types.ts'
import { request } from './request.ts'

export const keptPhotosApi = {
  listOfCase: (caseId: number) => request<CaseInspirationPhoto[]>('GET', `/cases/${caseId}/inspirations`),
  keep: (photoId: number, room: string) => request<SavedInspiration>('POST', `/photos/${photoId}/inspiration`, inspirationFromPhotoInput({ room })),
}
