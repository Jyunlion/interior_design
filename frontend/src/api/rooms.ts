import { request } from './client.ts'

export const roomsApi = {
  list: (caseId: number) => request<string[]>('GET', `/cases/${caseId}/rooms`),
}
