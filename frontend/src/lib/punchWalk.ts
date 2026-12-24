import type { PunchItem, PunchItemInput, PunchRecheckInput, PunchRoom, PunchRoomInput } from '../api/types.ts'
import { spaceNames } from './measurements.ts'
import type { QuickDraft } from './quickDrafts.ts'

export type RecheckDraft = PunchRecheckInput & { what: string }

export type WalkRoom = { name: string; found: number; clear: boolean; known: boolean }

export type ThisVisit = { found: Record<string, number>; clear: Record<string, boolean> }

type Round = { rooms: PunchRoom[]; items: PunchItem[]; drafts: QuickDraft[]; visit?: ThisVisit; extra?: string; now?: number }

const roundMs = 24 * 60 * 60 * 1000
const fewRooms = 3

export const looked = ({ found, clear }: WalkRoom) => clear || found > 0

const inThisRound = (at: string | null | undefined, now: number) => Boolean(at) && now - Date.parse(at ?? '') < roundMs

export function punchDrafts(drafts: QuickDraft[], caseId: number): QuickDraft[] {
  return drafts.filter(({ kind, caseId: of }) => of === caseId && (kind === 'punch' || kind === 'room' || kind === 'recheck'))
}

function placesToWalk(rooms: PunchRoom[], extra: string): { name: string; known: boolean }[] {
  const known = rooms.filter(({ kind }) => kind === 'room').map(({ name }) => name)
  const guessed = known.length < fewRooms ? spaceNames.filter((name) => !known.includes(name)) : []
  const added = extra && ![...known, ...guessed].includes(extra) ? [extra] : []
  return [...known.map((name) => ({ name, known: true })), ...[...guessed, ...added].map((name) => ({ name, known: false }))]
}

export function walkRooms({ rooms, items, drafts, visit, extra = '', now = Date.now() }: Round): WalkRoom[] {
  const recent = new Set(items.filter(({ createdAt }) => inThisRound(createdAt, now)).map(({ id }) => id))
  return placesToWalk(rooms, extra).map(({ name, known }) => {
    const stored = rooms.find((room) => room.name === name)
    const waiting = drafts.filter(({ kind, value }) => kind === 'punch' && (value as PunchItemInput | null)?.location === name).length
    const checked = drafts.filter(({ kind, value }) => kind === 'room' && (value as PunchRoomInput | null)?.room === name).sort((a, b) => Number(b.id) - Number(a.id))[0]
    return {
      name,
      known,
      found: Math.max((stored?.itemIds.filter((id) => recent.has(id)).length ?? 0) + waiting, visit?.found[name] ?? 0),
      clear: visit?.clear[name] ?? (checked?.value as PunchRoomInput | undefined)?.clear ?? inThisRound(stored?.clearedAt, now),
    }
  })
}

export function nextRoom(rooms: WalkRoom[], current: string): string | null {
  const at = rooms.findIndex(({ name }) => name === current)
  if (!rooms.some(({ known }) => known)) {
    return rooms[at + 1]?.name ?? null
  }
  return [...rooms.slice(at + 1), ...rooms.slice(0, Math.max(at, 0))].find((room) => room.known && !looked(room))?.name ?? null
}

export function notLookedAt(rooms: WalkRoom[]): string[] {
  return rooms.filter((room) => room.known && !looked(room)).map(({ name }) => name)
}

export type ItemGroup = { name: string; items: PunchItem[] }

const noPlace = '沒填位置'

export function itemsByRoom(items: PunchItem[], rooms: PunchRoom[]): ItemGroup[] {
  const groups = rooms.map(({ name, itemIds }) => ({ name: name || noPlace, items: items.filter(({ id }) => itemIds.includes(id)) }))
  const placed = new Set(rooms.flatMap(({ itemIds }) => itemIds))
  const others = new Map<string, PunchItem[]>()
  for (const item of items.filter(({ id }) => !placed.has(id))) {
    const name = item.location.trim() || noPlace
    others.set(name, [...(others.get(name) ?? []), item])
  }
  return [...groups, ...[...others].map(([name, own]) => ({ name, items: own }))].filter((group) => group.items.length > 0)
}

export function toRecheck(items: PunchItem[], rooms: PunchRoom[], drafts: QuickDraft[]): PunchItem[] {
  const answered = new Set(drafts.filter(({ kind }) => kind === 'recheck').map(({ value }) => (value as RecheckDraft | null)?.itemId))
  return itemsByRoom(
    items.filter((item) => item.status === 'open' && item.fixReport && !answered.has(item.id)),
    rooms,
  ).flatMap((group) => group.items)
}

export function sentBack(items: PunchItem[], now = Date.now()): PunchItem[] {
  return items.filter(({ status, fixReport, recheck }) => status === 'open' && !fixReport && inThisRound(recheck?.at, now))
}

export function foundThisRound(items: PunchItem[], now = Date.now()): PunchItem[] {
  return items.filter(({ createdAt }) => inThisRound(createdAt, now))
}

export function stillSending(drafts: QuickDraft[]): number {
  return drafts.filter(({ kind, refused }) => kind !== 'room' && refused === '').length
}
