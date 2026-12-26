import { request } from './request.ts'

export const roomsApi = {
  list: (caseId: number) => request<string[]>('GET', `/cases/${caseId}/rooms`),
}
