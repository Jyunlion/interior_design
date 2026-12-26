import { api } from '../api/client.ts'
import type { CrewAssignment } from '../api/types.ts'
import { addDays } from './schedule.ts'
import { boardDates, type Clash, crewClashes } from './scheduleBoard.ts'
import { useLoaded } from './useLoaded.ts'

const longestRange = 62
const noClashes: Clash[] = []

export function useVisitClashes(visits: CrewAssignment[], today: string): Clash[] {
  const booked = visits.filter((visit) => visit.crewName.trim() !== '' && visit.doneAt === null && visit.endsOn >= today)
  const from = booked.map(({ startsOn }) => (startsOn < today ? today : startsOn)).sort()[0] ?? ''
  const lastEnd = booked.map(({ endsOn }) => endsOn).sort().at(-1) ?? ''
  const to = from && lastEnd > addDays(from, longestRange) ? addDays(from, longestRange) : lastEnd
  const key = booked.map(({ id, crewName, startsOn, endsOn }) => [id, crewName, startsOn, endsOn].join(':')).join('|')
  const nearby = useLoaded(key ? `clashes:${key}` : null, () => api.listSchedule(from, to))
  if (!nearby.value) {
    return noClashes
  }
  const days = boardDates(from, Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1)
  return crewClashes(nearby.value, days, today).filter((clash) => clash.crews.some((crew) => booked.some(({ id }) => id === crew.id)))
}
