import type { ChangeOrder, LeftOutItem, MaterialInput, Measurement, PhotoCaptions, ProposalReaction, Quote, StopReason } from '../api/types.ts'
import { isStopReason } from './stopDays.ts'
import { blankItem, type DraftItem } from './items.ts'
import { measurementsBasis, type MeasurementDraft } from './measurements.ts'
import { isFields, load, store } from './deviceStore.ts'

export type LocalSiteLog = { logDate: string; summary: string; concealedWork: boolean; photoIds: number[]; stopReason?: StopReason | ''; onlyMe?: boolean; crews?: string[]; captions?: PhotoCaptions; savedAt: string }

export type LocalQuote = { basis: string; drafts: DraftItem[]; terms: string; discount: string; taxRate?: number; designCreditApplied?: boolean; exclusions?: string[]; leftOut?: LeftOutItem[]; savedAt: string }

export function clear(key: string): void {
  try {
    localStorage.removeItem(key)
  } catch {
    return
  }
}

function siteLogKey(caseId: number): string {
  return `siteLogDraft:${caseId}`
}

function quoteKey(quoteId: number): string {
  return `quoteDraft:${quoteId}`
}

const draftItemStrings = ['trade', 'name', 'unit', 'quantity', 'unitPrice', 'brandModel', 'note'] as const

function isDraftItem(value: unknown): value is DraftItem {
  return isFields(value) && draftItemStrings.every((field) => typeof value[field] === 'string') && typeof value.deduction === 'boolean'
}

export function loadLocalSiteLog(caseId: number): LocalSiteLog | null {
  return load<LocalSiteLog>(
    siteLogKey(caseId),
    (v) =>
      typeof v.logDate === 'string' &&
      typeof v.summary === 'string' &&
      typeof v.concealedWork === 'boolean' &&
      typeof v.savedAt === 'string' &&
      (v.stopReason === undefined || v.stopReason === '' || isStopReason(v.stopReason)) &&
      (v.crews === undefined || (Array.isArray(v.crews) && v.crews.every((crew) => typeof crew === 'string'))) &&
      (v.captions === undefined || isFields(v.captions)) &&
      (v.onlyMe === undefined || typeof v.onlyMe === 'boolean') &&
      Array.isArray(v.photoIds) &&
      v.photoIds.every((id) => typeof id === 'number'),
  )
}

export function saveLocalSiteLog(caseId: number, draft: Omit<LocalSiteLog, 'savedAt'>, now = new Date()): void {
  if (draft.summary.trim() === '' && draft.photoIds.length === 0 && !draft.stopReason) {
    clear(siteLogKey(caseId))
    return
  }
  store(siteLogKey(caseId), { ...draft, savedAt: now.toISOString() })
}

export function clearLocalSiteLog(caseId: number): void {
  clear(siteLogKey(caseId))
}

export function quoteBasis(quote: Pick<Quote, 'items' | 'terms' | 'discount' | 'exclusions'>): string {
  return JSON.stringify([quote.items, quote.terms, quote.discount, ...(quote.exclusions?.length ? [quote.exclusions] : [])])
}

export function loadLocalQuote(quote: Quote): LocalQuote | null {
  const local = load<LocalQuote>(
    quoteKey(quote.id),
    (v) =>
      typeof v.basis === 'string' &&
      typeof v.terms === 'string' &&
      typeof v.discount === 'string' &&
      (v.taxRate === undefined || typeof v.taxRate === 'number') &&
      (v.designCreditApplied === undefined || typeof v.designCreditApplied === 'boolean') &&
      (v.exclusions === undefined || (Array.isArray(v.exclusions) && v.exclusions.every((line) => typeof line === 'string'))) &&
      (v.leftOut === undefined || (Array.isArray(v.leftOut) && v.leftOut.every((item) => isFields(item) && typeof item.name === 'string' && typeof item.line === 'string'))) &&
      typeof v.savedAt === 'string' &&
      Array.isArray(v.drafts) &&
      v.drafts.every(isDraftItem),
  )
  if (!local || quote.status !== 'draft' || local.basis !== quoteBasis(quote)) {
    clear(quoteKey(quote.id))
    return null
  }
  return { ...local, drafts: local.drafts.map((d) => ({ ...d, key: blankItem().key })) }
}

export function saveLocalQuote(quote: Quote, draft: Pick<LocalQuote, 'drafts' | 'terms' | 'discount' | 'taxRate' | 'designCreditApplied' | 'exclusions' | 'leftOut'>, now = new Date()): void {
  store(quoteKey(quote.id), { ...draft, basis: quoteBasis(quote), savedAt: now.toISOString() })
}

export function clearLocalQuote(quoteId: number): void {
  clear(quoteKey(quoteId))
}

export function hasLocalQuote(quoteId: number): boolean {
  return load<LocalQuote>(quoteKey(quoteId), (v) => Array.isArray(v.drafts)) !== null
}

export type LocalQuoteNote = { suggested: string; text: string }

function quoteNoteKey(quoteId: number): string {
  return `quoteNote:${quoteId}`
}

export function loadLocalQuoteNote(quoteId: number): LocalQuoteNote | null {
  return load<LocalQuoteNote>(quoteNoteKey(quoteId), (v) => typeof v.suggested === 'string' && typeof v.text === 'string')
}

export function saveLocalQuoteNote(quoteId: number, note: LocalQuoteNote): void {
  if (note.text === note.suggested) {
    clear(quoteNoteKey(quoteId))
    return
  }
  store(quoteNoteKey(quoteId), note)
}

export type LocalChangeOrder = { title: string; reason: string; drafts: DraftItem[]; photoIds: number[]; extraDays?: string; replyDays?: number; savedAt: string }

function changeOrderKey(caseId: number): string {
  return `changeOrderDraft:${caseId}`
}

export function hasChangeOrderContent(draft: Omit<LocalChangeOrder, 'savedAt'>): boolean {
  return (
    draft.title.trim() !== '' ||
    draft.reason.trim() !== '' ||
    (draft.extraDays ?? '').trim() !== '' ||
    draft.photoIds.length > 0 ||
    draft.drafts.some((d) => d.name.trim() !== '' || d.unitPrice.trim() !== '')
  )
}

function readChangeOrder<T extends LocalChangeOrder>(key: string, valid: (value: Record<string, unknown>) => boolean = () => true): T | null {
  const local = load<T>(
    key,
    (v) =>
      valid(v) &&
      typeof v.title === 'string' &&
      typeof v.reason === 'string' &&
      typeof v.savedAt === 'string' &&
      (v.extraDays === undefined || typeof v.extraDays === 'string') &&
      (v.replyDays === undefined || typeof v.replyDays === 'number') &&
      Array.isArray(v.photoIds) &&
      v.photoIds.every((id) => typeof id === 'number') &&
      Array.isArray(v.drafts) &&
      v.drafts.every(isDraftItem),
  )
  return local && { ...local, drafts: local.drafts.map((d) => ({ ...d, key: blankItem().key })) }
}

export function loadLocalChangeOrder(caseId: number): LocalChangeOrder | null {
  return readChangeOrder(changeOrderKey(caseId))
}

export function saveLocalChangeOrder(caseId: number, draft: Omit<LocalChangeOrder, 'savedAt'>, now = new Date()): void {
  if (!hasChangeOrderContent(draft)) {
    clear(changeOrderKey(caseId))
    return
  }
  store(changeOrderKey(caseId), { ...draft, savedAt: now.toISOString() })
}

export function clearLocalChangeOrder(caseId: number): void {
  clear(changeOrderKey(caseId))
}

type LocalChangeOrderEdit = LocalChangeOrder & { basis: string }

function changeOrderEditKey(orderId: number): string {
  return `changeOrderEdit:${orderId}`
}

function changeOrderBasis({ title, reason, items, photoIds, extraDays, replyDays }: ChangeOrder): string {
  return JSON.stringify([title, reason, items, photoIds, extraDays, replyDays])
}

export function loadLocalChangeOrderEdit(order: ChangeOrder): LocalChangeOrder | null {
  const local = readChangeOrder<LocalChangeOrderEdit>(changeOrderEditKey(order.id), (v) => typeof v.basis === 'string')
  if (!local || order.status !== 'draft' || local.basis !== changeOrderBasis(order)) {
    clearLocalChangeOrderEdit(order.id)
    return null
  }
  return local
}

export function saveLocalChangeOrderEdit(order: ChangeOrder, draft: Omit<LocalChangeOrder, 'savedAt'>, now = new Date()): void {
  store(changeOrderEditKey(order.id), { ...draft, basis: changeOrderBasis(order), savedAt: now.toISOString() })
}

export function clearLocalChangeOrderEdit(orderId: number): void {
  clear(changeOrderEditKey(orderId))
}

export type LocalProposalReply = { optionId: number; reasons?: string[]; comment: string; marks: Record<string, ProposalReaction> }

function proposalReplyKey(token: string): string {
  return `proposalReply:${token}`
}

export function loadLocalProposalReply(token: string): LocalProposalReply | null {
  return load<LocalProposalReply>(
    proposalReplyKey(token),
    (v) => typeof v.optionId === 'number' && typeof v.comment === 'string' && isFields(v.marks) && Object.values(v.marks).every((mark) => mark === 'like' || mark === 'dislike'),
  )
}

export function saveLocalProposalReply(token: string, reply: LocalProposalReply): void {
  store(proposalReplyKey(token), reply)
}

export function clearLocalProposalReply(token: string): void {
  clear(proposalReplyKey(token))
}

export type LocalMaterial = Omit<MaterialInput, 'price' | 'leadDays'> & { price: string; leadDays?: string; savedAt: string }

const materialKey = 'materialDraft'
const materialStrings = ['trade', 'name', 'spec', 'vendor', 'vendorContact', 'price', 'unit', 'note'] as const

export function loadLocalMaterial(): LocalMaterial | null {
  return load<LocalMaterial>(
    materialKey,
    (v) =>
      typeof v.savedAt === 'string' &&
      materialStrings.every((field) => typeof v[field] === 'string') &&
      Array.isArray(v.photoIds) &&
      v.photoIds.every((id) => typeof id === 'number'),
  )
}

export function saveLocalMaterial(draft: Omit<LocalMaterial, 'savedAt'>, now = new Date()): void {
  store(materialKey, { ...draft, savedAt: now.toISOString() })
}

export function clearLocalMaterial(): void {
  clear(materialKey)
}

export type LocalMeasurements = { basis: string; drafts: MeasurementDraft[]; savedAt: string }

const measurementStrings = ['key', 'name', 'length', 'width', 'height', 'note'] as const
const openingStrings = ['key', 'width', 'height', 'count'] as const

function isMeasurementDraft(value: unknown): value is MeasurementDraft {
  return (
    isFields(value) &&
    measurementStrings.every((field) => typeof value[field] === 'string') &&
    Array.isArray(value.openings) &&
    value.openings.every((opening) => isFields(opening) && (opening.kind === 'door' || opening.kind === 'window') && openingStrings.every((field) => typeof opening[field] === 'string'))
  )
}

function measurementKey(caseId: number): string {
  return `measurementDraft:${caseId}`
}

export function loadLocalMeasurements(caseId: number): LocalMeasurements | null {
  return load<LocalMeasurements>(
    measurementKey(caseId),
    (v) => typeof v.basis === 'string' && typeof v.savedAt === 'string' && Array.isArray(v.drafts) && v.drafts.every(isMeasurementDraft),
  )
}

export function saveLocalMeasurements(caseId: number, saved: Measurement[], drafts: MeasurementDraft[], now = new Date()): void {
  store(measurementKey(caseId), { basis: measurementsBasis(saved), drafts, savedAt: now.toISOString() })
}

export function clearLocalMeasurements(caseId: number): void {
  clear(measurementKey(caseId))
}

export type LocalListReply<A> = { notes: Record<string, string>; added: A[]; draft: A; message?: string }

function listReplyKey(kind: string, token: string): string {
  return `${kind}Reply:${token}`
}

function isAdditionLike(value: unknown, blank: object): boolean {
  return isFields(value) && Object.entries(blank).every(([field, example]) => typeof value[field] === typeof example)
}

export function loadLocalListReply<A extends object>(kind: string, token: string, blank: A): LocalListReply<A> | null {
  return load<LocalListReply<A>>(
    listReplyKey(kind, token),
    (v) => isFields(v.notes) && Object.values(v.notes).every((note) => typeof note === 'string') && Array.isArray(v.added) && v.added.every((added) => isAdditionLike(added, blank)) && isAdditionLike(v.draft, blank),
  )
}

export function saveLocalListReply<A extends object>(kind: string, token: string, reply: LocalListReply<A>, empty: boolean): void {
  if (empty) {
    clear(listReplyKey(kind, token))
    return
  }
  store(listReplyKey(kind, token), reply)
}

function openedRoomsKey(kind: string, token: string): string {
  return `${kind}Rooms:${token}`
}

export function loadOpenedRooms(kind: string, token: string): string[] {
  return load<{ opened: string[] }>(openedRoomsKey(kind, token), (v) => Array.isArray(v.opened) && v.opened.every((space) => typeof space === 'string'))?.opened ?? []
}

export function saveOpenedRooms(kind: string, token: string, opened: string[]): void {
  store(openedRoomsKey(kind, token), { opened })
}

export function clearOpenedRooms(kind: string, token: string): void {
  clear(openedRoomsKey(kind, token))
}
