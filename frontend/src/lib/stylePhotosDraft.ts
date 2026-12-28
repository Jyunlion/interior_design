import { clear } from './localDrafts.ts'
import type { StyleMark, StyleOpinion, StylePhoto } from './stylePhotos.ts'
import { isFields, load, store } from './deviceStore.ts'

export type StylePhotosDraft = { photos: StylePhoto[]; marks: StyleMark[]; corrected: Record<string, StyleOpinion>; replace: boolean }

const reactions: unknown[] = ['like', 'dislike', 'skip']
const opinions: unknown[] = ['like', 'dislike', '']

function draftKey(caseId: number): string {
  return `stylePhotos:${caseId}`
}

function isStylePhoto(value: unknown): value is StylePhoto {
  return isFields(value) && typeof value.id === 'number' && typeof value.room === 'string' && Array.isArray(value.styles) && value.styles.every((style) => typeof style === 'string')
}

function isStyleMark(value: unknown): value is StyleMark {
  return isFields(value) && typeof value.id === 'number' && reactions.includes(value.reaction)
}

export function loadStylePhotosDraft(caseId: number): StylePhotosDraft | null {
  return load<StylePhotosDraft>(
    draftKey(caseId),
    (v) =>
      Array.isArray(v.photos) &&
      v.photos.length > 0 &&
      v.photos.every(isStylePhoto) &&
      Array.isArray(v.marks) &&
      v.marks.length <= v.photos.length &&
      v.marks.every(isStyleMark) &&
      isFields(v.corrected) &&
      Object.values(v.corrected).every((opinion) => opinions.includes(opinion)) &&
      typeof v.replace === 'boolean',
  )
}

export function saveStylePhotosDraft(caseId: number, draft: StylePhotosDraft | null): void {
  if (draft) {
    store(draftKey(caseId), draft)
  } else {
    clear(draftKey(caseId))
  }
}
