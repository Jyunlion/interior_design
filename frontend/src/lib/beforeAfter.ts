import type { PairablePhoto, PairablePhotoSource } from '../api/types.ts'

export const maxBeforeAfterPairs = 30
export const maxSpaceLength = 20

export const spaceChips = ['客廳', '餐廳', '廚房', '主臥', '次臥', '小孩房', '浴室', '陽台', '玄關', '書房'] as const

export const photoSourceLabels: Record<PairablePhotoSource, string> = {
  site_log: '施工日誌',
  change_order: '變更單',
  punch_item: '驗收缺失',
  punch_fix: '缺失改善',
  selection: '選材',
  crew: '師傅完工',
  photo_spot: '同角度拍照',
}

const sourceOrder: PairablePhotoSource[] = ['photo_spot', 'site_log', 'change_order', 'selection', 'crew', 'punch_item', 'punch_fix']

export type PhotoDay = { day: string; photos: PairablePhoto[] }
export type PhotoGroup = {
  source: PairablePhotoSource
  label: string
  days: PhotoDay[]
}

export function groupPairablePhotos(photos: PairablePhoto[]): PhotoGroup[] {
  return sourceOrder.flatMap((source) => {
    const ofSource = photos.filter((photo) => photo.source === source)
    if (ofSource.length === 0) {
      return []
    }
    const days = [...new Set(ofSource.map((photo) => photo.takenOn))].sort()
    return [
      {
        source,
        label: photoSourceLabels[source],
        days: days.map((day) => ({
          day,
          photos: ofSource.filter((photo) => photo.takenOn === day),
        })),
      },
    ]
  })
}

export function movedIds(ids: number[], id: number, delta: -1 | 1): number[] {
  const from = ids.indexOf(id)
  const to = from + delta
  if (from < 0 || to < 0 || to >= ids.length) {
    return ids
  }
  const next = [...ids]
  next[from] = ids[to]
  next[to] = id
  return next
}
