import type { ShareCrewPhotoItem } from '../api/types.ts'

export type PhotoItemChanges = { added: Record<number, number[]>; removed: number[] }

export const noPhotoItemChanges: PhotoItemChanges = { added: {}, removed: [] }

export function withPhotoAdded(changes: PhotoItemChanges, itemId: number, photoId: number, placeIn = (ids: number[]) => ids.length): PhotoItemChanges {
  const added = changes.added[itemId] ?? []
  return { ...changes, added: { ...changes.added, [itemId]: added.toSpliced(placeIn(added), 0, photoId) } }
}

export function withPhotoRemoved(changes: PhotoItemChanges, photoId: number): PhotoItemChanges {
  return { ...changes, removed: [...changes.removed, photoId] }
}

export function mergePhotoItems(items: ShareCrewPhotoItem[], changes: PhotoItemChanges): ShareCrewPhotoItem[] {
  return items.map((item) => ({
    ...item,
    ...(changes.added[item.id] && { answer: undefined, askedAgain: undefined }),
    photoIds: [...new Set([...item.photoIds, ...(changes.added[item.id] ?? [])])].filter((id) => !changes.removed.includes(id)),
  }))
}
