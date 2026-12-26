import { useCallback, useState } from 'react'
import type { PickPlace } from '../PhotoUploader.tsx'
import type { ShareCrewPhotoItem } from '../../api/types.ts'
import { mergePhotoItems, noPhotoItemChanges, withPhotoAdded, withPhotoRemoved } from '../../lib/crewPhotoItems.ts'
import { crewShareApi } from '../../api/crewShare.ts'

export type CrewPhotoItems = {
  items: ShareCrewPhotoItem[]
  removable: (item: ShareCrewPhotoItem, photoId: number) => boolean
  uploading: boolean
  add: (itemId: number, photoId: number, placeIn: PickPlace) => void
  remove: (itemId: number, photoId: number) => Promise<void>
  setPending: (itemId: number, pending: number) => void
}

export function useCrewPhotoItems(token: string, saved: ShareCrewPhotoItem[]): CrewPhotoItems {
  const [changes, setChanges] = useState(noPhotoItemChanges)
  const [pending, setPendingCounts] = useState<Record<number, number>>({})
  const setPending = useCallback((itemId: number, count: number) => setPendingCounts((current) => ((current[itemId] ?? 0) === count ? current : { ...current, [itemId]: count })), [])
  return {
    items: mergePhotoItems(saved, changes),
    removable: (item, photoId) => [...(item.removableIds ?? []), ...(changes.added[item.id] ?? [])].includes(photoId),
    uploading: Object.values(pending).some((count) => count > 0),
    add: (itemId, photoId, placeIn) => setChanges((current) => withPhotoAdded(current, itemId, photoId, placeIn)),
    remove: async (itemId, photoId) => {
      await crewShareApi.removeCrewPhotoItemPhoto(token, itemId, photoId)
      setChanges((current) => withPhotoRemoved(current, photoId))
    },
    setPending,
  }
}
