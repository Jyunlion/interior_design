import type { Measurement, MeasurementInput, MeasurementOpeningInput } from '../api/types.ts'

export const spaceNames = ['客廳', '餐廳', '主臥', '次臥', '廚房', '浴室', '陽台', '玄關'] as const

export const cm2PerPing = 33058
export const cmPerChi = 30.3
const maxSideCm = 10000
const maxHeightCm = 1000
const maxOpeningCount = 99
export const maxOpenings = 20

export type OpeningKind = MeasurementOpeningInput['kind']

export const openingLabels: Record<OpeningKind, string> = { door: '門', window: '窗' }

export type OpeningDraft = {
  key: string
  kind: OpeningKind
  width: string
  height: string
  count: string
}

export type MeasurementDraft = {
  key: string
  name: string
  length: string
  width: string
  height: string
  heightFrom?: string
  note: string
  openings: OpeningDraft[]
}

export type MeasurementMetrics = {
  pingTenths: number
  areaTenths: number
  perimeterTenths: number
  wallTenths: number | null
  wallPingTenths: number | null
  openingTenths: number
  openingsExceedWall: boolean
}

export type MeasurementKind = 'ping' | 'perimeter' | 'area' | 'wall' | 'wallPing' | 'floorWall' | 'floorWallPing'

export type QuantityOption = {
  kind: MeasurementKind
  label: string
  unit: string
  quantityMilli: number
}

let draftCounter = 0

function newKey(): string {
  draftCounter += 1
  return `m${Date.now().toString(36)}${draftCounter}`
}

export function tenths(value: number): number {
  return Math.round(value * 10 + Number.EPSILON)
}

export function formatTenths(value: number): string {
  return (value / 10).toFixed(1)
}

export type SpaceSizes = Pick<Measurement, 'lengthCm' | 'widthCm' | 'heightCm' | 'openings'>

export function floorCm2(m: SpaceSizes): number {
  return m.lengthCm * m.widthCm
}

export function perimeterCm(m: SpaceSizes): number {
  return 2 * (m.lengthCm + m.widthCm)
}

export function openingsCm2(m: SpaceSizes): number {
  return (m.openings ?? []).reduce((sum, opening) => sum + opening.widthCm * opening.heightCm * opening.count, 0)
}

export function wallCm2(m: SpaceSizes): number | null {
  return m.heightCm > 0 ? Math.max(0, perimeterCm(m) * m.heightCm - openingsCm2(m)) : null
}

export function doorWidthsCm(m: SpaceSizes): number {
  return (m.openings ?? []).reduce((sum, opening) => sum + (opening.kind === 'door' && opening.heightCm > 0 ? opening.widthCm * opening.count : 0), 0)
}

export function openingGap({ kind, widthCm, heightCm }: Pick<MeasurementOpeningInput, 'kind' | 'widthCm' | 'heightCm'>): string {
  return widthCm > 0 && heightCm > 0 ? '' : `${openingLabels[kind]}還缺${widthCm > 0 ? '高度' : '寬度'}`
}

export function openingGaps(m: Pick<SpaceSizes, 'openings'>, kinds: OpeningKind[] = ['door', 'window']): string {
  return [...new Set((m.openings ?? []).filter(({ kind }) => kinds.includes(kind)).map(openingGap))].filter(Boolean).join('、')
}

export function skirtingCm(m: SpaceSizes): number {
  return Math.max(0, perimeterCm(m) - doorWidthsCm(m))
}

function floorWallCm2(m: SpaceSizes): number | null {
  const wall = wallCm2(m)
  return wall === null ? null : floorCm2(m) + wall
}

type Conversion = { raw: (m: SpaceSizes) => number | null; divisor: number }

const conversions: Record<MeasurementKind, Conversion> = {
  ping: { raw: floorCm2, divisor: cm2PerPing },
  area: { raw: floorCm2, divisor: 10000 },
  perimeter: { raw: perimeterCm, divisor: cmPerChi },
  wall: { raw: wallCm2, divisor: 10000 },
  wallPing: { raw: wallCm2, divisor: cm2PerPing },
  floorWall: { raw: floorWallCm2, divisor: 10000 },
  floorWallPing: { raw: floorWallCm2, divisor: cm2PerPing },
}

export type MeasuredSum = {
  tenths: number
  parts: { name: string; tenths: number }[]
  withoutHeight: string[]
  undeducted: string[]
}

const wallKinds: readonly MeasurementKind[] = ['wall', 'wallPing', 'floorWall', 'floorWallPing']

export function sumMeasurements(spaces: Measurement[], kind: MeasurementKind): MeasuredSum {
  const { raw, divisor } = conversions[kind]
  const parts: MeasuredSum['parts'] = []
  const withoutHeight: string[] = []
  const undeducted: string[] = []
  let total = 0
  for (const space of spaces) {
    const value = raw(space)
    if (value === null) {
      withoutHeight.push(space.name)
      continue
    }
    total += value
    parts.push({ name: space.name, tenths: tenths(value / divisor) })
    const gaps = wallKinds.includes(kind) ? openingGaps(space) : ''
    if (gaps) {
      undeducted.push(`${space.name}的${gaps}`)
    }
  }
  return { tenths: tenths(total / divisor), parts, withoutHeight, undeducted }
}

export function sumFormula(sum: MeasuredSum, unit: string): string {
  const total = `${formatTenths(sum.tenths)} ${unit}`
  if (sum.parts.length < 2) {
    return `${sum.parts.map((part) => `${part.name}：`).join('')}${total}`
  }
  const shown = sum.parts.reduce((running, part) => running + part.tenths, 0)
  const rounded = shown === sum.tenths ? '' : '（先加總再取到小數一位）'
  return `${sum.parts.map((part) => `${part.name}：${formatTenths(part.tenths)}`).join('＋')}＝${total}${rounded}`
}

export function leftOutText({ withoutHeight, undeducted }: MeasuredSum): string {
  return [withoutHeight.length > 0 && `${withoutHeight.join('、')}沒填天花高，沒算進去`, undeducted.length > 0 && `${undeducted.join('、')}，還沒扣`].filter(Boolean).join('；')
}

export function measurementMetrics(m: SpaceSizes): MeasurementMetrics {
  const wall = wallCm2(m)
  return {
    pingTenths: tenths(floorCm2(m) / cm2PerPing),
    areaTenths: tenths(floorCm2(m) / 10000),
    perimeterTenths: tenths(perimeterCm(m) / cmPerChi),
    wallTenths: wall === null ? null : tenths(wall / 10000),
    wallPingTenths: wall === null ? null : tenths(wall / cm2PerPing),
    openingTenths: tenths(openingsCm2(m) / 10000),
    openingsExceedWall: wall !== null && openingsCm2(m) > perimeterCm(m) * m.heightCm,
  }
}

export function metricsText(metrics: MeasurementMetrics): string {
  const parts = [`${formatTenths(metrics.pingTenths)} 坪`, `${formatTenths(metrics.areaTenths)} m²`, `周長 ${formatTenths(metrics.perimeterTenths)} 尺`]
  if (metrics.wallTenths !== null) {
    const deducted = metrics.openingTenths > 0 ? `（已扣門窗 ${formatTenths(metrics.openingTenths)}）` : ''
    parts.push(`牆面 ${formatTenths(metrics.wallTenths)} m²${deducted}`)
  }
  return parts.join('・')
}

export function openingsProblem(m: SpaceSizes): string {
  if (openingsCm2(m) === 0) {
    return ''
  }
  if (m.heightCm === 0) {
    return '填了天花高才會算牆面、扣門窗'
  }
  return measurementMetrics(m).openingsExceedWall ? '門窗加起來比牆面大，請檢查尺寸' : ''
}

export function totalPingTenths(items: Measurement[]): number {
  return tenths(items.reduce((sum, m) => sum + floorCm2(m), 0) / cm2PerPing)
}

export function blankMeasurement(name = ''): MeasurementDraft {
  return { key: newKey(), name, length: '', width: '', height: '', note: '', openings: [] }
}

export function nextMeasurement(drafts: MeasurementDraft[], name: string): MeasurementDraft {
  const previous = drafts.findLast((draft) => Number(centimeters(draft.height)) > 0)
  return { ...blankMeasurement(name), ...(previous && { height: previous.height.trim(), heightFrom: previous.name.trim() || '上一個空間' }) }
}

export function typedHeight({ height, heightFrom }: Pick<MeasurementDraft, 'height' | 'heightFrom'>): string {
  return heightFrom ? '' : height.trim()
}

const usualDoor = { width: '90', height: '210' }

export function newOpening(drafts: MeasurementDraft[], kind: OpeningKind): OpeningDraft {
  const previous = drafts.flatMap((draft) => draft.openings).findLast((opening) => opening.kind === kind && opening.width.trim() && opening.height.trim())
  const { width, height } = previous ?? (kind === 'door' ? usualDoor : { width: '', height: '' })
  return { key: newKey(), kind, width, height, count: '1' }
}

export function nextSpaceName(drafts: Pick<MeasurementDraft, 'name'>[], base: string): string {
  const taken = new Set(drafts.map((d) => d.name.trim()))
  if (!taken.has(base)) {
    return base
  }
  let n = 2
  while (taken.has(`${base} ${n}`)) {
    n += 1
  }
  return `${base} ${n}`
}

export function measurementDrafts(items: Measurement[]): MeasurementDraft[] {
  return items.map((m) => ({
    key: newKey(),
    name: m.name,
    length: String(m.lengthCm),
    width: String(m.widthCm),
    height: m.heightCm > 0 ? String(m.heightCm) : '',
    note: m.note,
    openings: (m.openings ?? []).map((opening) => ({
      key: newKey(),
      kind: opening.kind,
      width: opening.widthCm > 0 ? String(opening.widthCm) : '',
      height: opening.heightCm > 0 ? String(opening.heightCm) : '',
      count: String(opening.count),
    })),
  }))
}

function centimeters(text: string): number | null {
  const trimmed = text.trim()
  return /^\d+$/.test(trimmed) ? Number(trimmed) : null
}

function sizeOrBlank(text: string): number | null {
  return text.trim() === '' ? 0 : centimeters(text) || null
}

export function draftOpeningGap(draft: OpeningDraft): string {
  const opening = draftOpening(draft)
  return opening ? openingGap(opening) : ''
}

function draftOpening(draft: OpeningDraft): MeasurementOpeningInput | null {
  const widthCm = sizeOrBlank(draft.width)
  const heightCm = sizeOrBlank(draft.height)
  const count = centimeters(draft.count.trim() || '1')
  return widthCm === null || heightCm === null || !count || widthCm + heightCm === 0 ? null : { kind: draft.kind, widthCm, heightCm, count }
}

export function draftMeasurement(draft: MeasurementDraft): MeasurementInput | null {
  const lengthCm = centimeters(draft.length)
  const widthCm = centimeters(draft.width)
  const heightCm = draft.height.trim() ? centimeters(draft.height) : 0
  if (lengthCm === null || widthCm === null || heightCm === null || lengthCm < 1 || widthCm < 1) {
    return null
  }
  const openings = draft.openings.map(draftOpening).filter((opening) => opening !== null)
  return { name: draft.name.trim(), lengthCm, widthCm, heightCm, note: draft.note.trim(), ...(openings.length > 0 ? { openings } : {}) }
}

export type MeasurementField = 'name' | 'length' | 'width' | 'height' | 'count'

export type ParsedMeasurements = { items: MeasurementInput[] } | { error: string; key: string; field: MeasurementField }

function isBlankOpening(opening: OpeningDraft): boolean {
  return !opening.width.trim() && !opening.height.trim()
}

function openingError(label: string, opening: OpeningDraft): { error: string; key: string; field: MeasurementField } | null {
  const checks = [
    { field: 'width', name: '寬', limit: maxSideCm, unit: '公分' },
    { field: 'height', name: '高', limit: maxHeightCm, unit: '公分' },
    { field: 'count', name: '數量', limit: maxOpeningCount, unit: '' },
  ] as const
  for (const { field, name, limit, unit } of checks) {
    if (opening[field].trim() === '') {
      continue
    }
    const value = centimeters(opening[field])
    if (value === null || value < 1 || value > limit) {
      return { error: `${label}的${openingLabels[opening.kind]}${name}請填 1 到 ${limit} 的整數${unit}`, key: opening.key, field }
    }
  }
  return null
}

export function parseMeasurements(drafts: MeasurementDraft[]): ParsedMeasurements {
  const items: MeasurementInput[] = []
  for (const draft of drafts) {
    const name = draft.name.trim()
    if (!name && !draft.length.trim() && !draft.width.trim() && !typedHeight(draft) && !draft.note.trim() && draft.openings.every(isBlankOpening)) {
      continue
    }
    const label = name ? `「${name}」` : '這個空間'
    if (!name) {
      return { error: '請填空間名稱', key: draft.key, field: 'name' }
    }
    for (const field of ['length', 'width'] as const) {
      const value = centimeters(draft[field])
      if (value === null || value < 1 || value > maxSideCm) {
        return { error: `${label}的${field === 'length' ? '長' : '寬'}請填 1 到 ${maxSideCm} 的整數公分`, key: draft.key, field }
      }
    }
    if (draft.height.trim()) {
      const height = centimeters(draft.height)
      if (height === null || height > maxHeightCm) {
        return { error: `${label}的天花高請填 0 到 ${maxHeightCm} 的整數公分，沒量可以空白`, key: draft.key, field: 'height' }
      }
    }
    const openings = draft.openings.filter((opening) => !isBlankOpening(opening))
    for (const opening of openings) {
      const problem = openingError(label, opening)
      if (problem) {
        return problem
      }
    }
    const item = draftMeasurement({ ...draft, openings })
    if (item) {
      items.push(item)
    }
  }
  return { items }
}

export function measurementsBasis(items: Measurement[]): string {
  return JSON.stringify(
    items.map((m) => [m.name, m.lengthCm, m.widthCm, m.heightCm, m.note, (m.openings ?? []).map((opening) => [opening.kind, opening.widthCm, opening.heightCm, opening.count])]),
  )
}

export function matchesSaved(drafts: MeasurementDraft[], saved: Measurement[]): boolean {
  const parsed = parseMeasurements(drafts)
  return 'items' in parsed && measurementsBasis(parsed.items) === measurementsBasis(saved)
}

export function draftSpacesText(drafts: MeasurementDraft[]): string {
  const spaces = drafts.map((draft) => {
    const measured = draftMeasurement(draft)
    return `${draft.name.trim() || '未命名空間'}${measured ? ` ${formatTenths(measurementMetrics(measured).pingTenths)} 坪` : '（還沒填完）'}`
  })
  return spaces.join('、') || '沒有空間'
}

const unitKinds: Record<string, MeasurementKind> = { 坪: 'ping', 尺: 'perimeter', 'm²': 'area', m2: 'area', 平方公尺: 'area' }

export function unitKind(unit: string): MeasurementKind | null {
  const key = unit.trim()
  return Object.hasOwn(unitKinds, key) ? unitKinds[key] : null
}

const quantityKinds: Omit<QuantityOption, 'quantityMilli'>[] = [
  { kind: 'ping', label: '地坪', unit: '坪' },
  { kind: 'perimeter', label: '周長', unit: '尺' },
  { kind: 'area', label: '面積', unit: 'm²' },
  { kind: 'wall', label: '牆面', unit: 'm²' },
  { kind: 'wallPing', label: '牆面', unit: '坪' },
]

export function quantityOptions(spaces: Measurement[], unit: string): QuantityOption[] {
  const matched = unitKind(unit)
  return quantityKinds
    .filter(({ kind }) => !matched || kind === matched || (matched === 'area' && kind === 'wall') || (matched === 'ping' && kind === 'wallPing'))
    .map((option) => ({ option, sum: sumMeasurements(spaces, option.kind) }))
    .filter(({ sum }) => sum.parts.length > 0)
    .map(({ option, sum }) => ({ ...option, quantityMilli: sum.tenths * 100 }))
}

export function pickedUnit(currentUnit: string, option: QuantityOption): string {
  return unitKind(currentUnit) ? currentUnit : option.unit
}
