import { clear } from './localDrafts.ts'
import { clearPendingPhotos } from './pendingPhotos.ts'
import { announceDrafts, quickDraftKeys, quickDraftPrefix } from './quickDraftKeys.ts'
import { randomKey } from './randomKey.ts'
import { currentLogin } from './sessionHint.ts'
import { isFields, load, store } from './deviceStore.ts'

export const quickKinds = { log: '日誌', expense: '支出', todo: '待辦', punch: '缺失', spot: '同角度照片', room: '看過的空間', recheck: '複驗', measure: '丈量照片', concealed: '封起來前的照片', candidate: '選材候選' } as const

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
  key: string
  pressed: { login: string | null } | null
  refused: string
  quiet?: boolean
}

const nothingToFillIn: readonly QuickKind[] = ['spot', 'room', 'recheck', 'measure', 'concealed', 'candidate']

export function opensInForm(kind: QuickKind): boolean {
  return !nothingToFillIn.includes(kind)
}

let lastId = 0

export function newQuickDraft(kind: QuickKind, target: { id: number; name: string }, day: string, now = Date.now()): QuickDraft {
  lastId = Math.max(now, lastId + 1)
  return { id: String(lastId), kind, caseId: target.id, caseName: target.name, day, value: null, photosWaiting: 0, photoCases: {}, savedAt: '', key: randomKey(), pressed: null, refused: '' }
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
  log: ({ summary, stopReason }) => [summary, stopReason && '停工'],
  expense: ({ amount, invoiceNo, input }) => [amount, invoiceNo, ...(isFields(input) ? [input.payee, input.trade, input.note] : [])],
  todo: ({ title }) => [title],
  punch: ({ location, trade, description }) => [location, trade, description],
  spot: ({ name }) => [name],
  room: ({ room }) => [room],
  recheck: ({ what }) => [what],
  measure: ({ space }) => [space],
  concealed: ({ name }) => [name],
  candidate: ({ location, item, spec }) => [location, item, spec],
}

export function photoIdsOf(value: QuickDraft['value']): number[] {
  const holder = isFields(value?.input) ? value.input : value
  return Array.isArray(holder?.photoIds) ? holder.photoIds : []
}

export function withPhotoIds(value: QuickDraft['value'], photoIds: number[]): QuickDraft['value'] {
  return isFields(value?.input) ? { ...value, input: { ...value.input, photoIds } } : { ...value, photoIds }
}

export function photoCount({ value, photosWaiting }: Pick<QuickDraft, 'value' | 'photosWaiting'>): number {
  return photosWaiting + photoIdsOf(value).length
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
  announceDrafts()
}

export function dropQuickDraft(id: string): Promise<void> {
  clear(quickDraftPrefix + id)
  announceDrafts()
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

function loadFrom(key: string): QuickDraft | null {
  const draft = load<QuickDraft>(key, isQuickDraft)
  return draft && { ...draft, key: draft.key || randomKey(), pressed: draft.pressed ?? null, refused: draft.refused ?? '' }
}

export function loadQuickDraft(id: string): QuickDraft | null {
  return loadFrom(quickDraftPrefix + id)
}

export function listQuickDrafts(): QuickDraft[] {
  return quickDraftKeys()
    .map(loadFrom)
    .filter((draft) => draft !== null)
    .sort((a, b) => b.savedAt.localeCompare(a.savedAt))
}

export function sendsByItself({ pressed, refused }: QuickDraft): boolean {
  return pressed !== null && pressed.login !== null && pressed.login === currentLogin() && refused === ''
}
