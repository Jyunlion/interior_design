import { borrowedExtendInput, borrowedReturnInput, borrowedSampleInput, borrowedSamplesInput } from './pageInputs.ts'
import type { BorrowedSample, BorrowedSampleInput, BorrowedSamples, BorrowedSamplesInput } from './types.ts'
import { request } from './request.ts'

export const borrowedApi = {
  list: () => request<BorrowedSamples>('GET', '/borrowed-samples'),
  borrow: (input: BorrowedSamplesInput) => request<BorrowedSample[]>('POST', '/borrowed-samples', borrowedSamplesInput(input)),
  update: (id: number, input: BorrowedSampleInput) => request<BorrowedSample>('PUT', `/borrowed-samples/${id}`, borrowedSampleInput(input)),
  delete: (id: number) => request<void>('DELETE', `/borrowed-samples/${id}`),
  setReturned: (ids: number[], returned: boolean) => request<BorrowedSample[]>('POST', '/borrowed-samples/return', borrowedReturnInput({ ids, returned })),
  extend: (ids: number[], returnOn: string) => request<BorrowedSample[]>('POST', '/borrowed-samples/extend', borrowedExtendInput({ ids, returnOn })),
  uploadPhoto: (file: File) => {
    const form = new FormData()
    form.append('photo', file)
    return request<{ id: number }>('POST', '/borrowed-sample-photos', form)
  },
}

export function borrowedPhotoUrl(id: number): string {
  return `/api/borrowed-sample-photos/${id}`
}
