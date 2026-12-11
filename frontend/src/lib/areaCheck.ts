import { areaUnits, type DraftItem } from './items.ts'

export type CopiedQuoteState = { copiedFromAreaPing: number }

export type AreaCheck = {
  sourcePing: number
  targetPing: number
  copied: Set<string>
}

function isAreaItem(item: DraftItem): boolean {
  return !item.deduction && areaUnits.includes(item.unit.trim())
}

function fingerprint(item: DraftItem): string {
  return [item.trade.trim(), item.name.trim(), item.unit.trim(), item.quantity.trim()].join('\u0000')
}

export function copiedAreaPing(state: unknown): number {
  if (typeof state !== 'object' || state === null) {
    return 0
  }
  const value = (state as Partial<CopiedQuoteState>).copiedFromAreaPing
  return typeof value === 'number' && value > 0 ? value : 0
}

export function areaCheckFor(sourcePing: number, targetPing: number, drafts: DraftItem[]): AreaCheck | null {
  if (sourcePing <= 0 || targetPing <= 0 || sourcePing === targetPing) {
    return null
  }
  const copied = new Set(drafts.filter(isAreaItem).map(fingerprint))
  return copied.size > 0 ? { sourcePing, targetPing, copied } : null
}

export function needsAreaCheck(check: AreaCheck | null, item: DraftItem): boolean {
  return check !== null && isAreaItem(item) && check.copied.has(fingerprint(item))
}

export function areaCheckNotice(check: AreaCheck, count: number): string {
  return `舊案 ${check.sourcePing} 坪、本案 ${check.targetPing} 坪，以坪計的 ${count} 項請檢查數量。`
}
