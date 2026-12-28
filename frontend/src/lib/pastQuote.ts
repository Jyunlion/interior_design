import type { Measurement, PastQuote, QuoteSource } from '../api/types.ts'
import { formatQuantity, halfWidth, parseQuantity } from './format.ts'
import { toDraftItems, type DraftItem } from './items.ts'
import { measuredQuantity } from './measuredLines.ts'

export type ConvertedBy = 'area' | 'measured'

export type PastLine = {
  old: DraftItem
  item: DraftItem
  convertedBy: ConvertedBy | null
  oldUnitPrice: number
  loweredPrice: number
  fromChange: boolean
}

export type LoadedPast = { areaPing: number; quotedAt: string; rows: { old: DraftItem; oldUnitPrice: number; loweredPrice: number; oneSpace: boolean; fromChange: boolean }[] }

const unitsThatGrowWithArea = new Set(['坪', 'm²', 'm2', '㎡', '平方公尺', '平方米', '才', '才數', '尺', '台尺', '呎', '公尺', '米', 'm'])

const furthestFromRatio = 1.5

export function growsWithArea(unit: string): boolean {
  return unitsThatGrowWithArea.has(halfWidth(unit).trim().toLowerCase())
}

export function loadedPast({ areaPing, quotedAt, items }: PastQuote): LoadedPast {
  const drafts = toDraftItems(items)
  return { areaPing, quotedAt, rows: items.map((item, index) => ({ old: drafts[index], oldUnitPrice: item.oldUnitPrice ?? 0, loweredPrice: item.loweredPrice ?? 0, oneSpace: item.oneSpace ?? false, fromChange: item.fromChange ?? false })) }
}

function toTenths(milli: number): number {
  return Math.max(100, Math.round(milli / 100) * 100)
}

function isPlausible(measured: number, expected: number): boolean {
  return measured <= expected * furthestFromRatio && measured * furthestFromRatio >= expected
}

export function convertPast({ areaPing: oldPing, rows }: LoadedPast, newPing: number, spaces: Measurement[]): PastLine[] {
  const ratio = oldPing > 0 && newPing > 0 ? newPing / oldPing : 1
  return rows.map(({ old, oldUnitPrice, loweredPrice, oneSpace, fromChange }) => {
    const milli = parseQuantity(old.quantity) ?? 0
    const kept: PastLine = { old, item: old, convertedBy: null, oldUnitPrice, loweredPrice, fromChange }
    if (!growsWithArea(old.unit)) {
      return kept
    }
    const scaled = ratio === 1 ? milli : toTenths(milli * ratio)
    const measured = oneSpace ? null : measuredQuantity(old, spaces)
    const useMeasured = measured !== null && isPlausible(measured, scaled)
    const next = useMeasured ? measured : scaled
    return next === milli ? kept : { ...kept, item: { ...old, quantity: formatQuantity(next) }, convertedBy: useMeasured ? 'measured' : 'area' }
  })
}

export function pastSummary(lines: PastLine[], reverted: string[]): string {
  const converted = (by: ConvertedBy) => lines.filter(({ old, convertedBy }) => convertedBy === by && !reverted.includes(old.key)).length
  const [byArea, byMeasured] = [converted('area'), converted('measured')]
  const repriced = lines.filter(({ oldUnitPrice }) => oldUnitPrice > 0).length
  const lowered = lines.filter(({ loweredPrice }) => loweredPrice > 0).length
  const kept = lines.length - byArea - byMeasured
  return [
    byArea > 0 ? `${byArea} 項照坪數換算` : '',
    byMeasured > 0 ? `${byMeasured} 項用這次的丈量` : '',
    kept > 0 ? `${kept} 項照舊案數量` : '',
    lowered > 0 ? `${lowered} 項降過價的帶平常價` : '',
    repriced > 0 ? `${repriced} 項換成項目庫較新的單價` : '',
  ]
    .filter(Boolean)
    .join('、')
}

export function convertedCount(lines: PastLine[], reverted: string[]): number {
  return lines.filter(({ old, convertedBy }) => convertedBy !== null && !reverted.includes(old.key)).length
}

export function areaNote(oldPing: number, newPing: number | null): string {
  if (newPing === null) {
    return '數量照舊案，加入後記得改。'
  }
  if (newPing <= 0) {
    return `這個案子還沒填坪數，數量先照舊案${oldPing > 0 ? `的 ${oldPing} 坪` : ''}，沒有換算。`
  }
  return oldPing <= 0 ? '舊案沒填坪數，沒辦法照坪數換算。' : ''
}

export function mostSimilarFirst(sources: QuoteSource[]): QuoteSource[] {
  return sources.toSorted((a, b) => a.rank - b.rank)
}
