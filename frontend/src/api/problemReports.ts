import { problemResolvedInput } from './pageInputs.ts'
import type { ProblemReport } from './types.ts'
import { request } from './request.ts'

type NewReport = { page: string; title: string; note: string; screen: string; photo: File | null }

export const problemReportsApi = {
  list: () => request<ProblemReport[]>('GET', '/problem-reports'),
  send: ({ page, title, note, screen, photo }: NewReport) => {
    const form = new FormData()
    Object.entries({ page, title, note, screen }).forEach(([name, value]) => form.append(name, value))
    if (photo) {
      form.append('photo', photo)
    }
    return request<ProblemReport>('POST', '/problem-reports', form)
  },
  setResolved: (id: number, resolved: boolean) => request<ProblemReport>('PUT', `/problem-reports/${id}`, problemResolvedInput({ resolved })),
  remove: (id: number) => request<void>('DELETE', `/problem-reports/${id}`),
}

export function problemPhotoUrl(id: number): string {
  return `/api/problem-reports/${id}/photo`
}
