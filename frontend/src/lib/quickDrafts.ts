import { clear, isFields, load, store } from './localDrafts.ts'
import { clearPendingPhotos } from './pendingPhotos.ts'
import { quickDraftKeys, quickDraftPrefix } from './quickDraftKeys.ts'

export const quickKinds = { log: '日誌', expense: '支出', todo: '待辦', punch: '缺失' } as const

export type QuickKind = keyof typeof quickKinds

export type QuickDraft = {
  id: string
  kind: QuickKind
  caseId: number
  caseName: string
  day: string
  value: Record<string, unknown> | null
  photosWaiting: number
  photoCases: Record<string, number>
  savedAt: string
}

let lastId = 0

export function newQuickDraft(kind: QuickKind, target: { id: number; name: string }, day: string, now = Date.now()): QuickDraft {
  lastId = Math.max(now, lastId + 1)
  return { id: String(lastId), kind, caseId: target.id, caseName: target.name, day, value: null, photosWaiting: 0, photoCases: {}, savedAt: '' }
}

export function photoScopeOf(draftId: string): string {
  return `quick:${draftId}`
}

function typedText(value: unknown): string {
  if (typeof value === 'string') {
    return value.trim()
  }
  return isFields(value) ? Object.values(value).map(typedText).join('') : ''
}

const contentOf: Record<QuickKind, (value: Record<string, unknown>) => unknown[]> = {
  log: ({ summary }) => [summary],
  expense: ({ amount, invoiceNo, input }) => [amount, invoiceNo, ...(isFields(input) ? [input.payee, input.trade, input.note] : [])],
  todo: ({ title }) => [title],
  punch: ({ location, trade, description }) => [location, trade, description],
}

function photoIdsOf(value: Record<string, unknown>): unknown[] {
  const holder = isFields(value.input) ? value.input : value
  return Array.isArray(holder.photoIds) ? holder.photoIds : []
}

export function photoCount({ value, photosWaiting }: Pick<QuickDraft, 'value' | 'photosWaiting'>): number {
  return photosWaiting + (value ? photoIdsOf(value).length : 0)
}

export function draftText({ kind, value }: Pick<QuickDraft, 'kind' | 'value'>): string {
  return value ? contentOf[kind](value).map(typedText).filter(Boolean).join('・') : ''
}

export function hasQuickContent(draft: Pick<QuickDraft, 'kind' | 'value' | 'photosWaiting'>): boolean {
  return photoCount(draft) > 0 || draftText(draft) !== ''
}

export function saveQuickDraft(draft: QuickDraft, now = new Date()): void {
  if (hasQuickContent(draft)) {
    store(quickDraftPrefix + draft.id, { ...draft, savedAt: now.toISOString() })
  } else {
    clear(quickDraftPrefix + draft.id)
  }
}

export function dropQuickDraft(id: string): Promise<void> {
  clear(quickDraftPrefix + id)
  return clearPendingPhotos(photoScopeOf(id))
}

function isQuickDraft(value: Record<string, unknown>): boolean {
  return (
    typeof value.id === 'string' &&
    typeof value.kind === 'string' &&
    value.kind in quickKinds &&
    typeof value.caseId === 'number' &&
    typeof value.caseName === 'string' &&
    typeof value.day === 'string' &&
    typeof value.photosWaiting === 'number' &&
    typeof value.savedAt === 'string' &&
    isFields(value.photoCases) &&
    (value.value === null || isFields(value.value))
  )
}

export function listQuickDrafts(): QuickDraft[] {
  return quickDraftKeys()
    .map((key) => load<QuickDraft>(key, isQuickDraft))
    .filter((draft) => draft !== null)
    .sort((a, b) => b.savedAt.localeCompare(a.savedAt))
}
