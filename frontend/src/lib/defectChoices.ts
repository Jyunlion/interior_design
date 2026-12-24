import { api, needsApi } from '../api/client.ts'
import { foldText, wholeHome } from './clientList.ts'
import { spaceNames } from './measurements.ts'
import { crewsOnDay } from './schedule.ts'
import { tradeChoices } from './selectionTrades.ts'
import { todayInTaipei } from './format.ts'
import { useLoaded } from './useLoaded.ts'

export type DefectChoices = { places: string[]; trades: string[]; ready: boolean }

const fewPlaces = 3

export function placeChoices(known: string[]): string[] {
  const places = new Map<string, string>()
  const add = (name: string) => {
    const key = foldText(name)
    if (key && name.trim() !== wholeHome && !places.has(key)) {
      places.set(key, name.trim())
    }
  }
  known.forEach(add)
  if (places.size < fewPlaces) {
    spaceNames.forEach(add)
  }
  return [...places.values()]
}

export function useDefectChoices(caseId: number): DefectChoices {
  const measured = useLoaded(`measurements:${caseId}`, () => api.listMeasurements(caseId))
  const needs = useLoaded(`needs:${caseId}`, () => needsApi.list(caseId))
  const earlier = useLoaded(`punch-items:${caseId}`, () => api.listPunchItems(caseId))
  const schedule = useLoaded(`schedule:${caseId}`, () => api.listCaseSchedule(caseId))
  const items = earlier.value ?? []
  const crews = schedule.value ?? []
  const today = crewsOnDay(crews, todayInTaipei())
  return {
    places: placeChoices([...(measured.value ?? []).map(({ name }) => name), ...(needs.value?.needs ?? []).map(({ space }) => space), ...items.map(({ location }) => location)]),
    trades: tradeChoices([...today, ...crews, ...items].map(({ trade }) => trade)),
    ready: [measured, needs, earlier, schedule].every(({ phase }) => phase !== 'loading'),
  }
}
