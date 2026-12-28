import type { PunchItem } from '../api/types.ts'

export type MarkSpot = { x: number; y: number }

const share = (value: number) => Math.min(Math.max(value, 0), 1)
const round = (value: number) => Math.round(value * 1000) / 10

export function spotAt(clientX: number, clientY: number, box: Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>): MarkSpot {
  return { x: share((clientX - box.left) / box.width), y: share((clientY - box.top) / box.height) }
}

function alongEdge(at: number, scale: number): { shift: number; shown: number } {
  if (scale <= 1) {
    return { shift: 0.5, shown: at }
  }
  const shift = share((at * scale - 0.5) / (scale - 1))
  return { shift, shown: at * scale - shift * (scale - 1) }
}

export type CoverPlace = { position: string; left: string; top: string }

export function coverPlace(photoRatio: number, frameRatio: number, { x, y }: MarkSpot): CoverPlace {
  const across = alongEdge(x, photoRatio / frameRatio)
  const down = alongEdge(y, frameRatio / photoRatio)
  return { position: `${round(across.shift)}% ${round(down.shift)}%`, left: `${round(across.shown)}%`, top: `${round(down.shown)}%` }
}

export function mainPhotoOf({ photoIds, mark }: Pick<PunchItem, 'photoIds' | 'mark'>): number | undefined {
  return mark?.photoId ?? photoIds[0]
}

export function originalPhotoOf(item: Pick<PunchItem, 'photoIds' | 'mark' | 'recheck'>): number | undefined {
  const main = mainPhotoOf(item)
  const latest = item.recheck?.photoId
  return latest && main === latest ? item.photoIds.find((id) => id !== latest) : main
}

export function markOn({ mark }: Pick<PunchItem, 'mark'>, photoId: number | undefined): MarkSpot | undefined {
  return mark && mark.photoId === photoId ? mark : undefined
}
