import { request } from './request.ts'
import type { AirconInput, AirconList, NeedLandingInput, DoorInput, DoorList, LightInput, LightList, CabinetInput, CabinetList, NeedInput, NeedList, NeedStatusInput, OutletInput, OutletList, ListSource, SurfaceInput, SurfaceSchedule, ClientItem, ClientItemSizeInput, ClientItemSizesUsedInput } from './types.ts'
import { casePageApi } from './casePage.ts'
import { api } from './client.ts'
import { clientItemsAskInput, clientItemSizeInput, clientItemSizesUsedInput, needInput, needLandingInput, needsInput, needStatusInput, outletInput, outletsInput, cabinetInput, cabinetsInput, surfacesInput, lightInput, lightsInput, airconInput, airconsInput, doorInput, doorsInput } from './pageInputs.ts'

export const needsApi = {
  list: (caseId: number) => request<NeedList>('GET', `/cases/${caseId}/needs`),
  add: (caseId: number, needs: NeedInput[]) => request<NeedList>('POST', `/cases/${caseId}/needs`, needsInput({ needs })),
  update: (id: number, input: NeedInput) => request<NeedList>('PUT', `/needs/${id}`, needInput(input)),
  setStatus: (id: number, input: NeedStatusInput) => request<NeedList>('PUT', `/needs/${id}/status`, needStatusInput(input)),
  remove: (id: number) => request<NeedList>('DELETE', `/needs/${id}`),
  link: (id: number, thing: NeedLandingInput) => request<NeedList>('POST', `/needs/${id}/landings`, needLandingInput(thing)),
  unlink: (landingId: number) => request<NeedList>('DELETE', `/need-landings/${landingId}`),
  markChecked: (landingId: number) => request<NeedList>('POST', `/need-landings/${landingId}/checked`),
  share: (caseId: number) => request<NeedList>('POST', `/cases/${caseId}/needs/share`),
  markReviewed: (caseId: number) => request<NeedList>('POST', `/cases/${caseId}/needs/reviewed`),
  recordReminder: api.recordNeedsReminder,
}

export const itemSizesApi = {
  ask: (caseId: number, names: string[]) => request<ClientItem[]>('POST', `/cases/${caseId}/client-items/ask-sizes`, clientItemsAskInput({ names })),
  markUsed: (caseId: number, input: ClientItemSizesUsedInput) => request<ClientItem[]>('POST', `/cases/${caseId}/client-items/sizes-used`, clientItemSizesUsedInput(input)),
  save: (id: number, input: ClientItemSizeInput) => request<ClientItem>('PUT', `/client-items/${id}/size`, clientItemSizeInput(input)),
}

export const outletsApi = {
  list: casePageApi.listOutlets,
  add: (caseId: number, outlets: OutletInput[]) => request<OutletList>('POST', `/cases/${caseId}/outlets`, outletsInput({ outlets })),
  update: (id: number, input: OutletInput) => request<OutletList>('PUT', `/outlets/${id}`, outletInput(input)),
  remove: (id: number) => request<OutletList>('DELETE', `/outlets/${id}`),
  sources: (caseId: number) => request<ListSource[]>('GET', `/cases/${caseId}/outlets/sources`),
  share: (caseId: number) => request<OutletList>('POST', `/cases/${caseId}/outlets/share`),
  markReviewed: (caseId: number) => request<OutletList>('POST', `/cases/${caseId}/outlets/reviewed`),
  recordReminder: api.recordOutletsReminder,
}

export const cabinetsApi = {
  list: casePageApi.listCabinets,
  add: (caseId: number, cabinets: CabinetInput[]) => request<CabinetList>('POST', `/cases/${caseId}/cabinets`, cabinetsInput({ cabinets })),
  update: (id: number, input: CabinetInput) => request<CabinetList>('PUT', `/cabinets/${id}`, cabinetInput(input)),
  remove: (id: number) => request<CabinetList>('DELETE', `/cabinets/${id}`),
  sources: (caseId: number) => request<ListSource[]>('GET', `/cases/${caseId}/cabinets/sources`),
  share: (caseId: number) => request<CabinetList>('POST', `/cases/${caseId}/cabinets/share`),
  markReviewed: (caseId: number) => request<CabinetList>('POST', `/cases/${caseId}/cabinets/reviewed`),
  recordReminder: api.recordCabinetsReminder,
}

export const lightsApi = {
  list: casePageApi.listLights,
  add: (caseId: number, lights: LightInput[]) => request<LightList>('POST', `/cases/${caseId}/lights`, lightsInput({ lights })),
  update: (id: number, input: LightInput) => request<LightList>('PUT', `/lights/${id}`, lightInput(input)),
  remove: (id: number) => request<LightList>('DELETE', `/lights/${id}`),
  sources: (caseId: number) => request<ListSource[]>('GET', `/cases/${caseId}/lights/sources`),
  share: (caseId: number) => request<LightList>('POST', `/cases/${caseId}/lights/share`),
  markReviewed: (caseId: number) => request<LightList>('POST', `/cases/${caseId}/lights/reviewed`),
  recordReminder: api.recordLightsReminder,
}

export const doorsApi = {
  list: casePageApi.listDoors,
  add: (caseId: number, doors: DoorInput[]) => request<DoorList>('POST', `/cases/${caseId}/doors`, doorsInput({ doors })),
  update: (id: number, input: DoorInput) => request<DoorList>('PUT', `/doors/${id}`, doorInput(input)),
  remove: (id: number) => request<DoorList>('DELETE', `/doors/${id}`),
  sources: (caseId: number) => request<ListSource[]>('GET', `/cases/${caseId}/doors/sources`),
  share: (caseId: number) => request<DoorList>('POST', `/cases/${caseId}/doors/share`),
  markReviewed: (caseId: number) => request<DoorList>('POST', `/cases/${caseId}/doors/reviewed`),
  recordReminder: api.recordDoorsReminder,
}

export const airconsApi = {
  list: casePageApi.listAircons,
  add: (caseId: number, aircons: AirconInput[]) => request<AirconList>('POST', `/cases/${caseId}/aircons`, airconsInput({ aircons })),
  update: (id: number, input: AirconInput) => request<AirconList>('PUT', `/aircons/${id}`, airconInput(input)),
  remove: (id: number) => request<AirconList>('DELETE', `/aircons/${id}`),
  sources: (caseId: number) => request<ListSource[]>('GET', `/cases/${caseId}/aircons/sources`),
  share: (caseId: number) => request<AirconList>('POST', `/cases/${caseId}/aircons/share`),
  markReviewed: (caseId: number) => request<AirconList>('POST', `/cases/${caseId}/aircons/reviewed`),
  recordReminder: api.recordAirconsReminder,
}

export const surfacesApi = {
  save: (caseId: number, surfaces: SurfaceInput[]) => request<SurfaceSchedule>('PUT', `/cases/${caseId}/surfaces`, surfacesInput({ surfaces })),
}
