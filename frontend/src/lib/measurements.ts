import type { Measurement, MeasurementInput } from '../api/types.ts'

export const spaceNames = ['客廳', '餐廳', '主臥', '次臥', '廚房', '浴室', '陽台', '玄關'] as const

const cm2PerPing = 33058
const cmPerChi = 30.3
const maxSideCm = 10000
const maxHeightCm = 1000

export type MeasurementDraft = {
  key: string
  name: string
  length: string
  width: string
  height: string
  note: string
}

export type MeasurementMetrics = {
  pingTenths: number
  areaTenths: number
  perimeterTenths: number
  wallTenths: number | null
  wallPingTenths: number | null
}

export type MeasurementKind = 'ping' | 'perimeter' | 'area' | 'wall' | 'wallPing'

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

function tenths(value: number): number {
  return Math.round(value * 10 + Number.EPSILON)
}

export function formatTenths(value: number): string {
  return (value / 10).toFixed(1)
}

export function measurementMetrics(m: Pick<Measurement, 'lengthCm' | 'widthCm' | 'heightCm'>): MeasurementMetrics {
  const areaCm2 = m.lengthCm * m.widthCm
  const perimeterCm = 2 * (m.lengthCm + m.widthCm)
  const wallCm2 = perimeterCm * m.heightCm
  return {
    pingTenths: tenths(areaCm2 / cm2PerPing),
    areaTenths: tenths(areaCm2 / 10000),
    perimeterTenths: tenths(perimeterCm / cmPerChi),
    wallTenths: m.heightCm > 0 ? tenths(wallCm2 / 10000) : null,
    wallPingTenths: m.heightCm > 0 ? tenths(wallCm2 / cm2PerPing) : null,
  }
}

export function metricsText(metrics: MeasurementMetrics): string {
  const parts = [`${formatTenths(metrics.pingTenths)} 坪`, `${formatTenths(metrics.areaTenths)} m²`, `周長 ${formatTenths(metrics.perimeterTenths)} 尺`]
  if (metrics.wallTenths !== null) {
    parts.push(`牆面 ${formatTenths(metrics.wallTenths)} m²`)
  }
  return parts.join('・')
}

export function totalPingTenths(items: Measurement[]): number {
  return tenths(items.reduce((sum, m) => sum + m.lengthCm * m.widthCm, 0) / cm2PerPing)
}

export function blankMeasurement(name = ''): MeasurementDraft {
  return { key: newKey(), name, length: '', width: '', height: '', note: '' }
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
  }))
}

function centimeters(text: string): number | null {
  const trimmed = text.trim()
  return /^\d+$/.test(trimmed) ? Number(trimmed) : null
}

export function draftMeasurement(draft: MeasurementDraft): MeasurementInput | null {
  const lengthCm = centimeters(draft.length)
  const widthCm = centimeters(draft.width)
  const heightCm = draft.height.trim() ? centimeters(draft.height) : 0
  if (lengthCm === null || widthCm === null || heightCm === null || lengthCm < 1 || widthCm < 1) {
    return null
  }
  return { name: draft.name.trim(), lengthCm, widthCm, heightCm, note: draft.note.trim() }
}

export type MeasurementField = 'name' | 'length' | 'width' | 'height'

export type ParsedMeasurements = { items: MeasurementInput[] } | { error: string; key: string; field: MeasurementField }

export function parseMeasurements(drafts: MeasurementDraft[]): ParsedMeasurements {
  const items: MeasurementInput[] = []
  for (const draft of drafts) {
    const name = draft.name.trim()
    if (!name && !draft.length.trim() && !draft.width.trim() && !draft.height.trim() && !draft.note.trim()) {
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
    const item = draftMeasurement(draft)
    if (item) {
      items.push(item)
    }
  }
  return { items }
}

const unitKinds: Record<string, MeasurementKind> = { 坪: 'ping', 尺: 'perimeter', 'm²': 'area', m2: 'area', 平方公尺: 'area' }

export function quantityOptions(m: Measurement, unit: string): QuantityOption[] {
  const metrics = measurementMetrics(m)
  const all: QuantityOption[] = [
    { kind: 'ping', label: '地坪', unit: '坪', quantityMilli: metrics.pingTenths * 100 },
    { kind: 'perimeter', label: '周長', unit: '尺', quantityMilli: metrics.perimeterTenths * 100 },
    { kind: 'area', label: '面積', unit: 'm²', quantityMilli: metrics.areaTenths * 100 },
  ]
  if (metrics.wallTenths !== null) {
    all.push({ kind: 'wall', label: '牆面', unit: 'm²', quantityMilli: metrics.wallTenths * 100 })
  }
  if (metrics.wallPingTenths !== null) {
    all.push({ kind: 'wallPing', label: '牆面', unit: '坪', quantityMilli: metrics.wallPingTenths * 100 })
  }
  const matched = unitKinds[unit.trim()]
  if (!matched) {
    return all
  }
  return all.filter((option) => option.kind === matched || (matched === 'area' && option.kind === 'wall') || (matched === 'ping' && option.kind === 'wallPing'))
}

export function pickedUnit(currentUnit: string, option: QuantityOption): string {
  return unitKinds[currentUnit.trim()] ? currentUnit : option.unit
}
