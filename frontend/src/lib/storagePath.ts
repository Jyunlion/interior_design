export type StorageFrom = 'cabinets' | 'first-meeting'

export const storagePath = (caseId: number, from: StorageFrom) => `/cases/${caseId}/storage?from=${from}`

export function storageBackPath(params: URLSearchParams, caseId: number): string {
  return `/cases/${caseId}/${params.get('from') === 'first-meeting' ? 'first-meeting' : 'cabinets'}`
}
