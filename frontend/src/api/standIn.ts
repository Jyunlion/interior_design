import { request } from './client.ts'
import { standInChoiceInput, standInToldInput, visitAnswersSeenInput, visitAsksInput } from './inputs.ts'
import type { StandIn, StandInToldInput } from './types.ts'

export const standInApi = {
  open: (visitId: number) => request<StandIn>('GET', `/schedule/${visitId}/stand-in`),
  ask: (visitId: number, crewContactIds: number[]) => request<StandIn>('POST', `/schedule/${visitId}/stand-in/asks`, visitAsksInput({ crewContactIds })),
  seen: (visitId: number, until: string) => request<StandIn>('POST', `/schedule/${visitId}/stand-in/seen`, visitAnswersSeenInput({ until })),
  choose: (visitId: number, askId: number) => request<StandIn>('POST', `/schedule/${visitId}/stand-in/choose`, standInChoiceInput({ askId })),
  told: (visitId: number, input: StandInToldInput) => request<StandIn>('POST', `/schedule/${visitId}/stand-in/told`, standInToldInput(input)),
  undo: (visitId: number) => request<StandIn>('POST', `/schedule/${visitId}/stand-in/undo`),
}
