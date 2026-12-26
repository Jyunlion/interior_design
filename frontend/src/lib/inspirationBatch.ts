import type { InspirationBatchInput, InspirationBatchResult } from '../api/types.ts'
import { clear } from './localDrafts.ts'
import { load, store } from './deviceStore.ts'

export const maxInspirationBatch = 60

export function addedText({ added, duplicate }: InspirationBatchResult): string {
  if (duplicate === 0) {
    return `✓ 已加 ${added} 張`
  }
  return added === 0 ? `這 ${duplicate} 張圖庫裡本來就有` : `✓ 已加 ${added} 張，另外 ${duplicate} 張本來就有`
}

export const emptyInspirationBatch: InspirationBatchInput = { photoIds: [], room: '', styles: [], note: '', source: '' }

type LocalInspirationBatch = InspirationBatchInput & { savedAt: string }

const draftKey = 'inspirationDraft'
const uploadsKeptMs = 6 * 24 * 60 * 60 * 1000

export function loadLocalInspirations(now = Date.now()): LocalInspirationBatch | null {
  return load<LocalInspirationBatch>(
    draftKey,
    (v) =>
      ['room', 'note', 'source', 'savedAt'].every((field) => typeof v[field] === 'string') &&
      now - Date.parse(String(v.savedAt)) < uploadsKeptMs &&
      Array.isArray(v.styles) &&
      v.styles.every((style) => typeof style === 'string') &&
      Array.isArray(v.photoIds) &&
      v.photoIds.every((id) => typeof id === 'number'),
  )
}

export function saveLocalInspirations(batch: InspirationBatchInput, now = new Date()): void {
  if (batch.photoIds.length === 0 && batch.note.trim() === '' && batch.source.trim() === '') {
    clear(draftKey)
  } else {
    store(draftKey, { ...batch, savedAt: now.toISOString() })
  }
}

export function clearLocalInspirations(): void {
  clear(draftKey)
}

let chosenPhotos: File[] = []

export function handOverChosenPhotos(files: File[]): void {
  chosenPhotos = files
}

export function takeChosenPhotos(): File[] {
  const files = chosenPhotos
  chosenPhotos = []
  return files
}
