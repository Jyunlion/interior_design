import { createContext } from 'react'
import type { DimensionLine } from '../api/types.ts'

export type Dimensions = { linesOf: (photoId: number) => DimensionLine[]; carry?: (fromPhotoId: number, toPhotoId: number, justDrawn?: boolean) => Promise<void> }

const none: DimensionLine[] = []

export const noDimensions: Dimensions = { linesOf: () => none }

export const DimensionsContext = createContext(noDimensions)

export function dimensionsOf(photos: { photoId: number; lines: DimensionLine[] }[] = []): Dimensions {
  const byPhoto = new Map(photos.map(({ photoId, lines }) => [photoId, lines]))
  return byPhoto.size === 0 ? noDimensions : { linesOf: (photoId) => byPhoto.get(photoId) ?? none }
}
