import { useState } from 'react'
import { keptPhotosApi } from '../api/keptPhotos.ts'
import { useLoaded } from './useLoaded.ts'
import { errorMessage } from '../api/request.ts'

export type KeptPhotos = {
  idOf: (photoId: number) => number | undefined
  keep: (photoId: number, room?: string) => Promise<void>
  refresh: () => void
  last: { photoId: number; id: number; error: string } | null
}

export function useKeptPhotos(caseId: number): KeptPhotos {
  const listed = useLoaded(`kept-photos:${caseId}`, () => keptPhotosApi.listOfCase(caseId))
  const [added, setAdded] = useState<Record<number, number>>({})
  const [last, setLast] = useState<KeptPhotos['last']>(null)

  return {
    idOf: (photoId) => added[photoId] ?? listed.value?.find((photo) => photo.photoId === photoId)?.inspirationId,
    keep: async (photoId, room = '') => {
      try {
        const { id } = await keptPhotosApi.keep(photoId, room)
        setAdded((current) => ({ ...current, [photoId]: id }))
        setLast({ photoId, id, error: '' })
      } catch (failure) {
        setLast({ photoId, id: 0, error: errorMessage(failure) })
      }
    },
    refresh: listed.reload,
    last,
  }
}
