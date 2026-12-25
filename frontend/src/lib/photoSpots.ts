import type { PhotoSpot, SpotPhoto } from '../api/types.ts'
import type { QuickDraft } from './quickDrafts.ts'
import { ownRoomsFirst } from './roomOffers.ts'
import { formatDay } from './schedule.ts'

export type SpotDraft = { spotId: number; name: string; photoIds: number[] }

export function waitingShots(drafts: QuickDraft[], caseId: number): QuickDraft[] {
  return drafts.filter((draft) => draft.kind === 'spot' && draft.caseId === caseId).reverse()
}

export function spotIdOf({ value }: QuickDraft): number {
  return typeof value?.spotId === 'number' ? value.spotId : 0
}

export function spotNameOf({ value }: QuickDraft): string {
  return typeof value?.name === 'string' ? value.name : ''
}

export function newestShot(shots: QuickDraft[], spotId: number): QuickDraft | undefined {
  return shots.findLast((shot) => spotIdOf(shot) === spotId)
}

export function takenToday(spot: PhotoSpot, shots: QuickDraft[], today: string): boolean {
  return spot.photos.some((photo) => photo.takenOn === today) || shots.some((shot) => spotIdOf(shot) === spot.id && shot.day === today)
}

export function spotsToShoot(spots: PhotoSpot[], shots: QuickDraft[], today: string): PhotoSpot[] {
  return spots.filter((spot) => !takenToday(spot, shots, today))
}

export function freeName(space: string, used: string[]): string {
  let name = space
  for (let count = 2; used.includes(name); count++) {
    name = `${space} ${count}`
  }
  return name
}

export function nameChoices(rooms: string[], used: string[]): string[] {
  return ownRoomsFirst(rooms).map((space) => freeName(space, used))
}

export function photoDay({ takenOn }: Pick<SpotPhoto, 'takenOn'>, today: string): string {
  const day = formatDay(takenOn)
  return takenOn.slice(0, 4) === today.slice(0, 4) ? day : `${takenOn.slice(0, 4)}/${day}`
}

export type PairState = 'none' | 'same' | 'older'

export function pairStateOf({ pair, photos }: PhotoSpot): PairState {
  if (!pair) {
    return 'none'
  }
  return pair.beforePhotoId === photos[0]?.id && pair.afterPhotoId === photos.at(-1)?.id ? 'same' : 'older'
}

export const defaultRatio = 3 / 4
const narrowest = 1 / 2
const widest = 2

export function frameRatio(width: number, height: number): number {
  return width > 0 && height > 0 ? Math.min(Math.max(width / height, narrowest), widest) : defaultRatio
}

export type Crop = { x: number; y: number; width: number; height: number }

export function centreCrop(width: number, height: number, ratio: number): Crop {
  const cropped = width / height > ratio ? { width: Math.round(height * ratio), height } : { width, height: Math.round(width / ratio) }
  return { ...cropped, x: Math.round((width - cropped.width) / 2), y: Math.round((height - cropped.height) / 2) }
}

export function nearestPlace(at: number, count: number): number {
  return Math.min(Math.max(Math.round(at), 0), Math.max(count - 1, 0))
}
