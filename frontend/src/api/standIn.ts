import { standInChoiceInput, standInPhoneInput, standInToldInput, visitAnswersSeenInput, visitAsksInput } from './pageInputs.ts'
import type { StandIn, StandInChoiceInput, StandInPhoneInput, StandInToldInput } from './types.ts'
import { request } from './request.ts'

export type StandInPlace = { visitId: number; from: string; to: string }

const at = ({ visitId, from, to }: StandInPlace, action = '') => `/schedule/${visitId}/stand-in${action}${from && `?from=${from}&to=${to}`}`

export const standInApi = {
  open: (place: StandInPlace) => request<StandIn>('GET', at(place)),
  ask: (place: StandInPlace, crewContactIds: number[]) => request<StandIn>('POST', at(place, '/asks'), visitAsksInput({ crewContactIds })),
  seen: (place: StandInPlace, until: string) => request<StandIn>('POST', at(place, '/seen'), visitAnswersSeenInput({ until })),
  phone: (place: StandInPlace, input: StandInPhoneInput) => request<StandIn>('POST', at(place, '/phone'), standInPhoneInput(input)),
  choose: (place: StandInPlace, input: StandInChoiceInput) => request<StandIn>('POST', at(place, '/choose'), standInChoiceInput(input)),
  told: (place: StandInPlace, input: StandInToldInput) => request<StandIn>('POST', at(place, '/told'), standInToldInput(input)),
  undo: (place: StandInPlace) => request<StandIn>('POST', at(place, '/undo')),
}
