import { photoSpotInput, photoSpotNameInput, photoSpotPhotoInput } from './inputs.ts'
import type { PhotoSpot, PhotoSpotInput } from './types.ts'
import { casePageApi } from './casePage.ts'
import { isRetryableError, request } from './request.ts'

export type SpotCase = { id: number; name: string; archivedAt: string | null }

export type CaseSpots = { of: SpotCase; spots: PhotoSpot[] }

const lastSeen = new Map<number, CaseSpots>()

function seen(caseSpots: CaseSpots): CaseSpots {
  lastSeen.set(caseSpots.of.id, caseSpots)
  return caseSpots
}

const spotsOf = (caseId: number) => request<PhotoSpot[]>('GET', `/cases/${caseId}/photo-spots`)

export const photoSpotsApi = {
  list: spotsOf,
  listOf: async ({ id, name, archivedAt }: SpotCase): Promise<PhotoSpot[]> => seen({ of: { id, name, archivedAt }, spots: await spotsOf(id) }).spots,
  open: async (caseId: number): Promise<CaseSpots> => {
    try {
      const [{ id, name, archivedAt }, spots] = await Promise.all([casePageApi.getCase(caseId), spotsOf(caseId)])
      return seen({ of: { id, name, archivedAt }, spots })
    } catch (failure) {
      const earlier = lastSeen.get(caseId)
      if (earlier && isRetryableError(failure)) {
        return earlier
      }
      throw failure
    }
  },
  create: (caseId: number, input: PhotoSpotInput) => request<PhotoSpot>('POST', `/cases/${caseId}/photo-spots`, photoSpotInput(input)),
  rename: (spotId: number, name: string) => request<PhotoSpot>('PUT', `/photo-spots/${spotId}`, photoSpotNameInput({ name })),
  remove: (spotId: number) => request<void>('DELETE', `/photo-spots/${spotId}`),
  addPhoto: (spotId: number, photoId: number) => request<PhotoSpot>('POST', `/photo-spots/${spotId}/photos`, photoSpotPhotoInput({ photoId })),
  removePhoto: (spotId: number, photoId: number) => request<PhotoSpot>('DELETE', `/photo-spots/${spotId}/photos/${photoId}`),
  pair: (spotId: number) => request<PhotoSpot>('POST', `/photo-spots/${spotId}/before-after`),
}
