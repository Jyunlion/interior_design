import type { DefectReportInput, ShareDefectReport } from '../api/types.ts'
import { clear, isFields, load, store } from './localDrafts.ts'
import { spaceNames } from './measurements.ts'
import { randomKey } from './randomKey.ts'

export type DefectDraft = Omit<DefectReportInput, 'name'>

export const maxDefectPhotos = 5
export const maxDefectText = 500
export const maxDefectRoom = 40
export const seePhoto = '見照片'

const enoughRooms = 3

export function roomChoices(rooms: string[]): string[] {
  return rooms.length >= enoughRooms ? rooms : [...new Set([...rooms, ...spaceNames])]
}

export function blankDefect(location = ''): DefectDraft {
  return { key: randomKey(), location, description: '', photoIds: [] }
}

export function defectPhotosKey(token: string): string {
  return `defectReport:${token}`
}

function hasContent({ description, photoIds }: DefectDraft, photosWaiting: number): boolean {
  return description.trim() !== '' || photoIds.length > 0 || photosWaiting > 0
}

function isMark(value: unknown): boolean {
  return value === undefined || (isFields(value) && ['photoId', 'x', 'y'].every((field) => typeof value[field] === 'number'))
}

export function loadDefectDraft(token: string): DefectDraft | null {
  return load<DefectDraft>(
    defectPhotosKey(token),
    (v) => ['key', 'location', 'description'].every((field) => typeof v[field] === 'string') && Array.isArray(v.photoIds) && v.photoIds.every((id) => typeof id === 'number') && isMark(v.mark),
  )
}

export function keepDefectDraft(token: string, draft: DefectDraft, photosWaiting: number): void {
  if (hasContent(draft, photosWaiting)) {
    store(defectPhotosKey(token), draft)
  } else {
    clear(defectPhotosKey(token))
  }
}

export function forgetDefectDraft(token: string): void {
  clear(defectPhotosKey(token))
}

export function markToSend({ mark, photoIds }: Pick<DefectDraft, 'mark' | 'photoIds'>): DefectDraft['mark'] {
  return mark && mark.photoId === photoIds[0] ? mark : undefined
}

export function defectToSend(draft: DefectDraft, name: string): DefectReportInput {
  return { ...draft, location: draft.location.trim(), description: draft.description.trim() || seePhoto, name: name.trim(), mark: markToSend(draft) }
}

export const waitsForAnswer = ({ status }: Pick<ShareDefectReport, 'status'>) => status === 'open'
