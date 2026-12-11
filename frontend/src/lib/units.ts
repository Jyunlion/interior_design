import type { CatalogItem } from '../api/types.ts'

export const commonUnits = ['式', '坪', '才', '尺', '組', '片', '樘', 'm²', '處', '台'] as const

const maxCatalogUnits = 4

export function catalogUnits(catalog: Pick<CatalogItem, 'unit' | 'useCount'>[]): string[] {
  const uses = new Map<string, number>()
  for (const item of catalog) {
    const unit = item.unit.trim()
    if (unit && !(commonUnits as readonly string[]).includes(unit)) {
      uses.set(unit, (uses.get(unit) ?? 0) + Math.max(item.useCount, 0) + 1)
    }
  }
  return [...uses.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, maxCatalogUnits)
    .map(([unit]) => unit)
}

export function quickUnits(catalog: Pick<CatalogItem, 'unit' | 'useCount'>[]): string[] {
  return [...commonUnits, ...catalogUnits(catalog)]
}
