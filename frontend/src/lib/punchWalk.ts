import type { PunchItem, PunchItemInput, PunchRecheckInput, PunchRoom, PunchRoomInput } from '../api/types.ts'
import { openItemsByTrade } from './punch.ts'
import { itemsByPlace } from './punchPlaces.ts'
import type { QuickDraft } from './quickDrafts.ts'
import { roomsToInspect } from './roomOffers.ts'

export type RecheckDraft = PunchRecheckInput & { what: string }

export type WalkRoom = { name: string; found: number; clear: boolean; known: boolean }

export type ThisVisit = { found: Record<string, number>; clear: Record<string, boolean> }

type Round = { rooms: PunchRoom[]; items: PunchItem[]; drafts: QuickDraft[]; visit?: ThisVisit; extra?: string; now?: number }

const pauseMs = 3 * 60 * 60 * 1000

export const looked = ({ found, clear }: WalkRoom) => clear || found > 0

function roundStart(moments: (string | null | undefined)[], now: number): number {
  const times = moments.flatMap((at) => (at ? [Date.parse(at)] : [])).sort((a, b) => b - a)
  return times.reduce((start, time) => (start - time < pauseMs ? Math.min(start, time) : start), now)
}

const itemMoments = (items: PunchItem[]) => items.flatMap(({ createdAt, recheck }) => [createdAt, recheck?.at])

const since = (at: string | null | undefined, start: number) => Boolean(at) && Date.parse(at ?? '') >= start

export function punchDrafts(drafts: QuickDraft[], caseId: number): QuickDraft[] {
  return drafts.filter(({ kind, caseId: of }) => of === caseId && (kind === 'punch' || kind === 'room' || kind === 'recheck'))
}

type Place = { name: string; known: boolean }

function placesToWalk(rooms: PunchRoom[], extra: string): Place[] {
  const own = rooms.filter(({ kind }) => kind === 'room')
  const planned = own.filter(({ fromDefects }) => !fromDefects).map(({ name }) => name)
  const names = [...new Set([...planned, ...roomsToInspect(planned), ...own.map(({ name }) => name), ...rooms.filter(({ kind, name }) => kind === 'unplaced' && name).map(({ name }) => name), ...(extra ? [extra] : [])])]
  return names.map((name) => ({ name, known: own.some((room) => room.name === name) }))
}

export function walkRooms({ rooms, items, drafts, visit, extra = '', now = Date.now() }: Round): WalkRoom[] {
  const start = roundStart([...itemMoments(items), ...rooms.map(({ clearedAt }) => clearedAt)], now)
  const recent = new Set(items.filter(({ createdAt }) => since(createdAt, start)).map(({ id }) => id))
  const typedIn = new Set(rooms.filter(({ kind }) => kind === 'unplaced').map(({ name }) => name))
  return placesToWalk(rooms, extra)
    .map(({ name, known }) => {
      const stored = rooms.find((room) => room.name === name)
      const waiting = drafts.filter(({ kind, value }) => kind === 'punch' && (value as PunchItemInput | null)?.location === name).length
      const checked = drafts.filter(({ kind, value }) => kind === 'room' && (value as PunchRoomInput | null)?.room === name).sort((a, b) => Number(b.id) - Number(a.id))[0]
      return {
        name,
        known,
        found: Math.max((stored?.itemIds.filter((id) => recent.has(id)).length ?? 0) + waiting, visit?.found[name] ?? 0),
        clear: visit?.clear[name] ?? (checked?.value as PunchRoomInput | undefined)?.clear ?? since(stored?.clearedAt, start),
      }
    })
    .filter((room) => room.known || room.name === extra || !typedIn.has(room.name) || looked(room))
}

const listIsGuessed = (rooms: WalkRoom[]) => rooms.some((room) => !room.known && !looked(room))

export function nextRoom(rooms: WalkRoom[], current: string): string | null {
  const at = rooms.findIndex(({ name }) => name === current)
  const ahead = rooms.slice(at + 1).filter((room) => !looked(room))
  const passed = rooms.slice(0, Math.max(at, 0)).filter((room) => room.known && !looked(room))
  return [...ahead, ...passed][0]?.name ?? null
}

export function lookedText(rooms: WalkRoom[]): string {
  const seen = rooms.filter(looked).length
  return listIsGuessed(rooms) ? (seen > 0 ? `看過 ${seen} 間` : '') : `看過 ${seen}／${rooms.length}`
}

export function allLookedAt(rooms: WalkRoom[]): boolean {
  return rooms.every(looked)
}

export function notLookedAt(rooms: WalkRoom[]): string[] {
  return rooms.filter((room) => room.known && !looked(room)).map(({ name }) => name)
}

export type ItemGroup = { name: string; items: PunchItem[] }

const noPlace = '沒填位置'

export function itemsByRoom(items: PunchItem[], rooms: PunchRoom[]): ItemGroup[] {
  const groups = rooms.map(({ name, itemIds }) => ({ name: name || noPlace, items: items.filter(({ id }) => itemIds.includes(id)) }))
  const placed = new Set(rooms.flatMap(({ itemIds }) => itemIds))
  const others = items.filter(({ id }) => !placed.has(id))
  return [...groups, ...itemsByPlace(others, noPlace)].filter((group) => group.items.length > 0)
}

export function toRecheck(items: PunchItem[], rooms: PunchRoom[], drafts: QuickDraft[]): PunchItem[] {
  const answered = new Set(drafts.filter(({ kind }) => kind === 'recheck').map(({ value }) => (value as RecheckDraft | null)?.itemId))
  return itemsByRoom(
    items.filter((item) => item.status === 'open' && item.fixReport && !answered.has(item.id)),
    rooms,
  ).flatMap((group) => group.items)
}

export function sentBack(items: PunchItem[], now = Date.now()): PunchItem[] {
  const start = roundStart(itemMoments(items), now)
  return items.filter(({ status, fixReport, recheck }) => status === 'open' && !fixReport && since(recheck?.at, start))
}

export type RecheckResult = { passed: number; failed: number }

export function recheckResult(items: PunchItem[], drafts: QuickDraft[], now = Date.now()): RecheckResult {
  const start = roundStart([...itemMoments(items), ...items.map(({ fixedAt }) => fixedAt)], now)
  const passed = new Set(items.filter(({ status, fixReport, fixedAt }) => status === 'fixed' && fixReport && since(fixedAt, start)).map(({ id }) => id))
  const failed = new Set(sentBack(items, now).map(({ id }) => id))
  for (const { kind, value, refused } of drafts) {
    const answer = kind === 'recheck' && refused === '' ? (value as RecheckDraft | null) : null
    if (answer) {
      ;(answer.passed ? passed : failed).add(answer.itemId)
    }
  }
  return { passed: passed.size, failed: failed.size }
}

export function recheckResultText({ passed, failed }: RecheckResult): string {
  return [passed > 0 && `通過 ${passed} 項`, failed > 0 && `還要改 ${failed} 項`].filter(Boolean).join('，')
}

export type LeftToFix = { total: number; rooms: { name: string; count: number; items: PunchItem[] }[] }

export function leftToFix(items: PunchItem[], rooms: PunchRoom[], drafts: QuickDraft[]): LeftToFix {
  const saved = itemsByRoom(
    openItemsByTrade(items).flatMap((group) => group.items),
    rooms,
  )
  const waiting = drafts.filter(({ kind, refused }) => kind === 'punch' && refused === '').map(({ value }) => (value as PunchItemInput | null)?.location.trim() || noPlace)
  const names = [...new Set([...saved.map(({ name }) => name), ...waiting])]
  const left = names.map((name) => {
    const own = saved.find((group) => group.name === name)?.items ?? []
    return { name, items: own, count: own.length + waiting.filter((place) => place === name).length }
  })
  return { total: left.reduce((sum, { count }) => sum + count, 0), rooms: left }
}

export function walkEndTitle(total: number, recorded: number): { title: string; detail: string } {
  if (total === 0) {
    return { title: '走完了', detail: '' }
  }
  if (recorded >= total) {
    return { title: `這次記下 ${total} 項`, detail: '' }
  }
  return { title: `還有 ${total} 項要改`, detail: recorded > 0 ? `這次記下 ${recorded} 項，之前記的 ${total - recorded} 項` : '' }
}

export function recordedOnWalk(state: unknown): number {
  const recorded = typeof state === 'object' && state !== null ? (state as Record<string, unknown>).recorded : undefined
  return typeof recorded === 'number' ? recorded : 0
}

export function stillSending(drafts: QuickDraft[]): number {
  return drafts.filter(({ kind, refused }) => kind !== 'room' && refused === '').length
}
