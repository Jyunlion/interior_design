import { roomsApi } from '../api/rooms.ts'
import { useLoaded } from './useLoaded.ts'

export function useCaseRooms(caseId: number): { rooms: string[]; ready: boolean } {
  const { value, phase } = useLoaded(`rooms:${caseId}`, () => roomsApi.list(caseId))
  return { rooms: value ?? [], ready: phase !== 'loading' }
}
