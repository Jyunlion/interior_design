import { selectionsAskedInput, selectionSeenInput, showroomTripInput } from './pageInputs.ts'
import { request } from './request.ts'
import type { Selection, SelectionSeenInput, Showroom, ShowroomTrip } from './types.ts'

export const showroomApi = {
  get: (caseId: number) => request<Showroom>('GET', `/cases/${caseId}/showroom-trip`),
  plan: (caseId: number, trip: ShowroomTrip) => request<ShowroomTrip>('PUT', `/cases/${caseId}/showroom-trip`, showroomTripInput(trip)),
  asked: (caseId: number, selectionIds: number[]) => request<void>('POST', `/cases/${caseId}/selections-asked`, selectionsAskedInput({ selectionIds })),
  setSeen: (selectionId: number, input: SelectionSeenInput) => request<Selection>('PUT', `/selections/${selectionId}/seen`, selectionSeenInput(input)),
}
