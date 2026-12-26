import { createContext } from 'react'
import type { PhotoDimensions } from '../api/types.ts'
import type { WaitingPhoto } from './photoDimensions.ts'

export type CaseDimensions = { photos: PhotoDimensions[]; waiting: WaitingPhoto[]; sentByOthers: number[]; phase: 'loading' | 'ready' | 'failed'; reload: () => void }

export const noCaseDimensions: CaseDimensions = { photos: [], waiting: [], sentByOthers: [], phase: 'loading', reload: () => undefined }

export const CaseDimensionsContext = createContext(noCaseDimensions)

export function mayDraw({ phase, sentByOthers }: CaseDimensions, photoId: number): boolean {
  return phase === 'ready' && !sentByOthers.includes(photoId)
}

export function newPhotoPath(caseId: number): string {
  return `/cases/${caseId}/measurements?photo=new`
}

export function drawPath(caseId: number, photoId: number, space = ''): string {
  return `/cases/${caseId}/measurements?${new URLSearchParams({ photo: String(photoId), ...(space.trim() && { space: space.trim() }) })}`
}
