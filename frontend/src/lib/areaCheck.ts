import type { QuoteAreaCheck } from '../api/types.ts'
import { formatQuantity } from './format.ts'
import { areaUnits, type DraftItem } from './items.ts'

export type AreaCheck = {
  sourcePing: number
  targetPing: number
  copied: Set<string>
}

function isAreaItem(item: Pick<DraftItem, 'unit' | 'deduction'>): boolean {
  return !item.deduction && areaUnits.includes(item.unit.trim())
}

function fingerprint(item: Pick<DraftItem, 'trade' | 'name' | 'unit' | 'quantity'>): string {
  return [item.trade.trim(), item.name.trim(), item.unit.trim(), item.quantity.trim()].join('\u0000')
}

export function areaCheckFor(stored: QuoteAreaCheck | null | undefined, targetPing: number): AreaCheck | null {
  if (!stored || stored.sourcePing <= 0 || targetPing <= 0 || stored.sourcePing === targetPing) {
    return null
  }
  const copied = new Set(
    stored.items
      .map((item) => ({ ...item, quantity: formatQuantity(item.quantityMilli), deduction: false }))
      .filter(isAreaItem)
      .map(fingerprint),
  )
  return copied.size > 0 ? { sourcePing: stored.sourcePing, targetPing, copied } : null
}

export function needsAreaCheck(check: AreaCheck | null, item: DraftItem): boolean {
  return check !== null && isAreaItem(item) && check.copied.has(fingerprint(item))
}

export function areaCheckNotice(check: AreaCheck, count: number): string {
  return `舊案 ${check.sourcePing} 坪、本案 ${check.targetPing} 坪，以坪計的 ${count} 項請檢查數量。`
}
