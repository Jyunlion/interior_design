import { casePageApi } from '../api/casePage.ts'
import type { ReadinessGap } from '../api/types.ts'
import { openAircons } from './aircons.ts'
import { openCabinets } from './cabinets.ts'
import { openDoors } from './doors.ts'
import { openLights } from './lights.ts'
import type { OpenRow } from './openRows.ts'
import { openSurfaces } from './openSurfaces.ts'
import { openOutlets } from './outlets.ts'

const readers: Partial<Record<ReadinessGap['kind'], (caseId: number) => Promise<OpenRow[]>>> = {
  outlets: async (caseId) => openOutlets((await casePageApi.listOutlets(caseId)).outlets),
  lights: async (caseId) => openLights((await casePageApi.listLights(caseId)).lights),
  doors: async (caseId) => openDoors((await casePageApi.listDoors(caseId)).doors),
  aircons: async (caseId) => openAircons((await casePageApi.listAircons(caseId)).aircons),
  surfaces: async (caseId) => openSurfaces(await casePageApi.getSurfaces(caseId)),
  cabinets: async (caseId) => openCabinets((await casePageApi.listCabinets(caseId)).cabinets),
}

export function undecidedReader({ kind, undecided = 0 }: Pick<ReadinessGap, 'kind' | 'undecided'>): ((caseId: number) => Promise<OpenRow[]>) | null {
  return undecided > 0 ? (readers[kind] ?? null) : null
}
