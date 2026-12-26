import type { CrewAssignment, PunchItem, PunchRoom } from './types.ts'
import { casePageApi } from './casePage.ts'
import { isRetryableError, request } from './request.ts'

export type WalkCase = { id: number; name: string; address: string; clientName: string; archivedAt: string | null }

export type PunchWalk = { of: WalkCase; rooms: PunchRoom[]; items: PunchItem[]; crews: Pick<CrewAssignment, 'trade'>[] }

const lastSeen = new Map<number, PunchWalk>()

export const punchWalkApi = {
  rooms: (caseId: number) => request<PunchRoom[]>('GET', `/cases/${caseId}/punch-rooms`),
  open: async (caseId: number): Promise<PunchWalk> => {
    try {
      const [of, rooms, items, crews] = await Promise.all([casePageApi.getCase(caseId), punchWalkApi.rooms(caseId), casePageApi.listPunchItems(caseId), casePageApi.listCaseSchedule(caseId)])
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
