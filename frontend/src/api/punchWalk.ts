import { api, isRetryableError, request } from './client.ts'
import type { CrewAssignment, PunchItem, PunchRoom } from './types.ts'

export type WalkCase = { id: number; name: string; address: string; clientName: string; archivedAt: string | null }

export type PunchWalk = { of: WalkCase; rooms: PunchRoom[]; items: PunchItem[]; crews: Pick<CrewAssignment, 'trade'>[] }

const lastSeen = new Map<number, PunchWalk>()

export const punchWalkApi = {
  rooms: (caseId: number) => request<PunchRoom[]>('GET', `/cases/${caseId}/punch-rooms`),
  open: async (caseId: number): Promise<PunchWalk> => {
    try {
      const [of, rooms, items, crews] = await Promise.all([api.getCase(caseId), punchWalkApi.rooms(caseId), api.listPunchItems(caseId), api.listCaseSchedule(caseId)])
      const walk = { of, rooms, items, crews }
      lastSeen.set(caseId, walk)
      return walk
    } catch (failure) {
      const earlier = lastSeen.get(caseId)
      if (earlier && isRetryableError(failure)) {
        return earlier
      }
      throw failure
    }
  },
}
