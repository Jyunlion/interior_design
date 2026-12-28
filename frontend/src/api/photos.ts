import type { Photo } from './types.ts'
import { request } from './request.ts'

export const photosApi = {
  uploadPhoto: (caseId: number, file: File) => {
    const form = new FormData()
    form.append('photo', file)
    return request<Photo>('POST', `/cases/${caseId}/photos`, form)
  },
}
