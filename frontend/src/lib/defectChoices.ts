import { useCaseRooms } from './caseRooms.ts'
import { todayInTaipei } from './format.ts'
import { roomsToInspect } from './roomOffers.ts'
import { tradeChoices } from './selectionTrades.ts'
import { useLoaded } from './useLoaded.ts'
import { casePageApi } from '../api/casePage.ts'
import { crewsOnDay } from './crewsOnDay.ts'

export type DefectChoices = { places: string[]; trades: string[]; ready: boolean }

export function useDefectChoices(caseId: number): DefectChoices {
  const { rooms, ready } = useCaseRooms(caseId)
  const earlier = useLoaded(`punch-items:${caseId}`, () => casePageApi.listPunchItems(caseId))
  const schedule = useLoaded(`schedule:${caseId}`, () => casePageApi.listCaseSchedule(caseId))
  const crews = schedule.value ?? []
  const today = crewsOnDay(crews, todayInTaipei())
  return {
    places: roomsToInspect(rooms),
    trades: tradeChoices([...today, ...crews, ...(earlier.value ?? [])].map(({ trade }) => trade)),
    ready: ready && [earlier, schedule].every(({ phase }) => phase !== 'loading'),
  }
}
