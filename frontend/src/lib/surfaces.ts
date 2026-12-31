import type { Measurement, SurfaceChoice, SurfaceFinish, SurfaceFinishInput, SurfaceInput, SurfaceKey, SurfaceSchedule } from '../api/types.ts'
import { parseWholeNumber } from './format.ts'
import { type SharedSpecs, sharedSpecs } from './sharedSpecs.ts'
import { cm2PerPing, cmPerChi, doorWidthsCm, floorCm2, formatTenths, openingGaps, openingsCm2, perimeterCm, skirtingCm, tenths, wallCm2 } from './measurements.ts'

export const surfaceKeys: SurfaceKey[] = ['floor', 'wall', 'ceiling', 'skirting']

export const surfaceLabels: Record<SurfaceKey, string> = { floor: '地板', wall: '牆面', ceiling: '天花', skirting: '踢腳' }

export const wasteChoices = [0, 5, 10, 15, 20]
export const maxSurfaceMaterial = 60
export const maxSurfacePart = 20
export const maxSurfaceParts = 6

export type FinishState = 'skipped' | 'covered' | 'unchosen' | 'waiting' | 'rejected' | 'unsigned' | 'confirmed' | 'own'

export type FinishView = {
  part: string
  finish: SurfaceFinish | null
  choice: SurfaceChoice | null
  state: FinishState
  title: string
  spec: string
  net: number | null
  amount: number | null
}

export type SurfaceView = {
  space: string
  surface: SurfaceKey
  gross: number | null
  missing: string
  overflow: boolean
  main: FinishView
  parts: FinishView[]
}

export type RoomView = { space: string; measured: boolean; surfaces: SurfaceView[] }

export function surfacesPath(caseId: number, from?: 'selections'): string {
  return `/cases/${caseId}/surfaces${from ? `?from=${from}` : ''}`
}

export function withWaste(raw: number, percent: number): number {
  return Math.round((raw * (100 + percent)) / 100)
}

const rawOf: Record<SurfaceKey, (room: Measurement) => number | null> = { floor: floorCm2, wall: wallCm2, ceiling: floorCm2, skirting: skirtingCm }

export function grossOf(rooms: Measurement[], surface: SurfaceKey): number | null {
  const raws = rooms.map(rawOf[surface])
  return raws.length === 0 || raws.includes(null) ? null : raws.reduce<number>((sum, raw) => sum + (raw ?? 0), 0)
}

function squareMetres(cm2: number): string {
  return `${formatTenths(tenths(cm2 / 10000))} m²`
}

export function quoteUnit(surface: SurfaceKey): string {
  return surface === 'skirting' ? '尺' : '坪'
}

export function quoteTenths(raw: number, surface: SurfaceKey): number {
  return tenths(raw / (surface === 'skirting' ? cmPerChi : cm2PerPing))
}

export function quoteText(raw: number, surface: SurfaceKey): string {
  return `${formatTenths(quoteTenths(raw, surface))} ${quoteUnit(surface)}`
}

export function sizeText(raw: number, surface: SurfaceKey): string {
  return `${quoteText(raw, surface)}（${surface === 'skirting' ? `${formatTenths(tenths(raw / 100))} m` : squareMetres(raw)}）`
}

function openingsText(rooms: Measurement[]): string {
  const cm2 = rooms.reduce((sum, room) => sum + openingsCm2(room), 0)
  return cm2 > 0 ? `，扣門窗 ${squareMetres(cm2)}` : ''
}

export function undeductedText(rooms: Measurement[], surface: SurfaceKey): string {
  if (surface !== 'wall' && surface !== 'skirting') {
    return ''
  }
  const gaps = [...new Set(rooms.map((room) => openingGaps(room, surface === 'wall' ? ['door', 'window'] : ['door'])))].filter(Boolean)
  return gaps.length > 0 ? `${gaps.join('、')}，還沒扣` : ''
}

export function basisText(rooms: Measurement[], surface: SurfaceKey): string {
  const each = (text: (room: Measurement) => string) => rooms.map(text).join('＋')
  switch (surface) {
    case 'floor':
    case 'ceiling':
      return each(({ lengthCm, widthCm }) => `長 ${lengthCm} × 寬 ${widthCm} cm`)
    case 'wall':
      return `${each((room) => `周長 ${perimeterCm(room)} × 高 ${room.heightCm} cm`)}${openingsText(rooms)}`
    case 'skirting': {
      const doors = rooms.reduce((sum, room) => sum + doorWidthsCm(room), 0)
      return `${each((room) => `周長 ${perimeterCm(room)} cm`)}${doors > 0 ? `，扣門寬 ${doors} cm` : ''}`
    }
  }
}

export function partRaw({ widthCm, heightCm }: Pick<SurfaceFinishInput, 'widthCm' | 'heightCm'>, surface: SurfaceKey): number {
  return surface === 'skirting' ? widthCm : widthCm * heightCm
}

export function choiceTitle({ location, item }: Pick<SurfaceChoice, 'location' | 'item'>): string {
  return [location, item].filter(Boolean).join(' ')
}

export function choiceSpec({ spec, options, status }: SurfaceChoice): string {
  return status === 'waiting' && options > 1 ? `${options} 款讓業主選` : spec
}

function viewFinish(finish: SurfaceFinish | null, part: string, net: number | null, choices: SurfaceChoice[]): FinishView {
  const choice = choices.find(({ id }) => id === finish?.selectionId) ?? null
  const state = finish?.skipped ? 'skipped' : choice ? choice.status : finish?.material ? 'own' : 'unchosen'
  const amount = net === null || finish?.skipped ? null : withWaste(net, finish?.wastePercent ?? 0)
  return { part, finish, choice, state, title: choice ? choiceTitle(choice) : (finish?.material ?? ''), spec: choice ? choiceSpec(choice) : '', net, amount }
}

export function viewSurface({ rooms, choices, finishes }: SurfaceSchedule, space: string, surface: SurfaceKey): SurfaceView {
  const measured = rooms.filter(({ name }) => name === space)
  const own = finishes.filter((finish) => finish.space === space && finish.surface === surface)
  const gross = grossOf(measured, surface)
  const parts = own.filter(({ part }) => part)
  const divided = parts.reduce((sum, part) => sum + partRaw(part, surface), 0)
  const main = viewFinish(own.find(({ part }) => !part) ?? null, '', gross === null ? null : Math.max(0, gross - divided), choices)
  return {
    space,
    surface,
    gross,
    missing: gross !== null ? '' : measured.length === 0 ? '還沒量' : '沒填天花高',
    overflow: gross !== null && divided > gross,
    main: main.state === 'unchosen' && gross !== null && divided >= gross && parts.length > 0 ? { ...main, state: 'covered' } : main,
    parts: parts.map((part) => viewFinish(part, part.part, partRaw(part, surface), choices)),
  }
}

export function scheduleRooms(schedule: SurfaceSchedule): RoomView[] {
  const measured = new Set(schedule.rooms.map(({ name }) => name))
  const spaces = new Set([...measured, ...schedule.finishes.map(({ space }) => space)])
  return [...spaces].map((space) => ({ space, measured: measured.has(space), surfaces: surfaceKeys.map((surface) => viewSurface(schedule, space, surface)) }))
}

export function surfaceRowKey({ space, surface }: Pick<SurfaceView, 'space' | 'surface'>): string {
  return `${space}-${surface}`
}

export function finishText({ title, spec }: Pick<FinishView, 'title' | 'spec'>): string {
  return [title, spec].filter(Boolean).join(' ')
}

export function sharedSurfaceSpecs(rooms: RoomView[]): SharedSpecs {
  const chosen = rooms.filter(({ surfaces }) => surfaces.some(({ main }) => main.title))
  return sharedSpecs(chosen.map(({ surfaces }) => surfaces.map(({ surface, main }) => ({ label: surfaceLabels[surface], text: finishText(main) }))))
}

export function firstUnchosen(rooms: RoomView[]): SurfaceView | undefined {
  return rooms.flatMap(({ surfaces }) => surfaces).find(({ main, parts }) => [main, ...parts].some(({ state }) => state === 'unchosen'))
}

export type SurfaceGaps = { unmeasured: number; unchosen: number; waiting: number; again: number; unsigned: number }

const gapStates: Record<Exclude<keyof SurfaceGaps, 'unmeasured'>, FinishState> = { unchosen: 'unchosen', waiting: 'waiting', again: 'rejected', unsigned: 'unsigned' }

export function gapsOf(surfaces: SurfaceView[]): SurfaceGaps {
  const finishes = surfaces.flatMap(({ main, parts }) => [main, ...parts])
  const counted = (key: keyof typeof gapStates) => finishes.filter(({ state }) => state === gapStates[key]).length
  return {
    unmeasured: surfaces.filter(({ gross, main }) => gross === null && main.state !== 'skipped').length,
    unchosen: counted('unchosen'),
    waiting: counted('waiting'),
    again: counted('again'),
    unsigned: counted('unsigned'),
  }
}

const gapNames: Record<keyof SurfaceGaps, string> = { unmeasured: '沒量', unchosen: '沒選', waiting: '業主還沒確認', again: '業主不喜歡', unsigned: '價差還沒簽' }

export function gapsText(gaps: SurfaceGaps): string {
  return (Object.keys(gapNames) as (keyof SurfaceGaps)[])
    .filter((key) => gaps[key] > 0)
    .map((key) => `${gapNames[key]} ${gaps[key]}`)
    .join('・')
}

export function scheduleSummary(schedule: SurfaceSchedule): string {
  const rooms = scheduleRooms(schedule)
  const gaps = gapsText(gapsOf(rooms.flatMap(({ surfaces }) => surfaces)))
  return `${rooms.length} 個空間${gaps ? `・${gaps}` : '都定了'}`
}

export const stateLabels: Record<FinishState, { label: string; tone: string }> = {
  skipped: { label: '不做', tone: 'muted' },
  covered: { label: '都分出去了', tone: 'muted' },
  unchosen: { label: '沒選', tone: 'warning' },
  waiting: { label: '業主還沒確認', tone: 'warning' },
  rejected: { label: '業主不喜歡', tone: 'rejected' },
  unsigned: { label: '價差還沒簽', tone: 'warning' },
  confirmed: { label: '業主已選定', tone: 'confirmed' },
  own: { label: '自己寫的', tone: 'muted' },
}

export type FinishDraft = {
  key: number
  part: string
  width: string
  height: string
  selectionId: number
  material: string
  wastePercent: number
  skipped: boolean
}

let nextDraftKey = 0

export function finishDraft(finish?: SurfaceFinishInput | null): FinishDraft {
  nextDraftKey += 1
  return {
    key: nextDraftKey,
    part: finish?.part ?? '',
    width: finish?.widthCm ? String(finish.widthCm) : '',
    height: finish?.heightCm ? String(finish.heightCm) : '',
    selectionId: finish?.selectionId ?? 0,
    material: finish?.material ?? '',
    wastePercent: finish?.wastePercent ?? 0,
    skipped: finish?.skipped ?? false,
  }
}

function centimetres(text: string): number {
  const typed = parseWholeNumber(text) ?? 0
  return typed > 0 && typed <= 99999 ? typed : 0
}

export function readDraft({ part, width, height, selectionId, material, wastePercent, skipped }: FinishDraft): SurfaceFinishInput {
  return { part: part.trim(), widthCm: centimetres(width), heightCm: centimetres(height), selectionId, material: material.trim(), wastePercent, skipped }
}

export function partsProblem(parts: FinishDraft[], surface: SurfaceKey): string {
  const inRange = (cm: number) => cm >= 1 && cm <= 10000
  for (const [index, draft] of parts.entries()) {
    const { part, widthCm, heightCm } = readDraft(draft)
    if (!part) {
      return '分出來的那一塊要寫名稱，例如主牆'
    }
    if (parts.slice(0, index).some((other) => other.part.trim() === part)) {
      return `有兩塊都叫「${part}」，請換個名稱`
    }
    if (!inRange(widthCm) || (surface !== 'skirting' && !inRange(heightCm))) {
      return `「${part}」的${surface === 'skirting' ? '長度' : '寬和高'}請填 1 到 10000 的整數公分`
    }
  }
  return ''
}

export function partsOf({ finishes }: SurfaceSchedule, space: string, surface: SurfaceKey): SurfaceFinishInput[] {
  return finishes
    .filter((finish) => finish.space === space && finish.surface === surface && finish.part)
    .map(({ part, widthCm, heightCm, selectionId, material, wastePercent, skipped }) => ({ part, widthCm, heightCm, selectionId, material, wastePercent, skipped }))
}

export function surfaceInputs(schedule: SurfaceSchedule, space: string, surface: SurfaceKey, main: SurfaceFinishInput, parts: SurfaceFinishInput[], alsoIn: string[]): SurfaceInput[] {
  return [{ space, surface, finishes: [main, ...parts] }, ...alsoIn.map((other) => ({ space: other, surface, finishes: [main, ...partsOf(schedule, other, surface)] }))]
}
