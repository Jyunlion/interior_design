import { photoDimensionsCopyInput } from './pageInputs.ts'
import type { CasePhotoDimensions, PhotoDimensions } from './types.ts'
import { request } from './request.ts'

export const photoDimensionsApi = {
  listOfCase: (caseId: number) => request<CasePhotoDimensions>('GET', `/cases/${caseId}/photo-dimensions`),
  copy: (photoId: number, fromPhotoId: number) => request<PhotoDimensions>('POST', `/photos/${photoId}/dimensions/copies`, photoDimensionsCopyInput({ fromPhotoId })),
  remove: (photoId: number) => request<void>('DELETE', `/photos/${photoId}/dimensions`),
}
