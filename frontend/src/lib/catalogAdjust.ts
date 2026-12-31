import type { CatalogAdjustment, CatalogPriceAdjustInput, CatalogPriceChange, UndoneCatalogAdjustment } from '../api/types.ts'
import type { PriceAdjustRule } from './priceAdjust.ts'

export type AdjustPurpose = 'cost' | 'price'

export const purposes: { value: AdjustPurpose; label: string }[] = [
  { value: 'cost', label: '廠商漲價（調成本）' },
  { value: 'price', label: '我要調售價' },
]

export function adjustInput(purpose: AdjustPurpose, trades: string[], rule: PriceAdjustRule | null, mode: PriceAdjustRule['mode'], keepMargin: boolean, picked: CatalogPriceChange[] | null = null): CatalogPriceAdjustInput {
  const cost = purpose === 'cost'
  return { trades, mode, value: rule?.value ?? 0, includeCost: cost, keepPrice: cost && !keepMargin, keepMargin: cost && keepMargin, itemIds: picked?.map(({ id }) => id) ?? null, seen: picked?.map(({ id, oldPrice, oldCost }) => ({ id, price: oldPrice, cost: oldCost })) ?? null }
}

function marginOf(price: number, cost: number): number {
  return ((price - cost) / price) * 100
}

const oneDecimal = (value: number) => Math.round(value * 10) / 10

export type MarginMove = { before: number; after: number; items: number }

export function marginMove(changes: CatalogPriceChange[]): MarginMove | null {
  const known = changes.filter(({ oldPrice, newPrice, oldCost, newCost }) => oldPrice > 0 && newPrice > 0 && oldCost > 0 && newCost > 0)
  if (known.length === 0) {
    return null
  }
  const average = (each: (change: CatalogPriceChange) => number) => oneDecimal(known.reduce((sum, change) => sum + each(change), 0) / known.length)
  return { before: average(({ oldPrice, oldCost }) => marginOf(oldPrice, oldCost)), after: average(({ newPrice, newCost }) => marginOf(newPrice, newCost)), items: known.length }
}

export function marginText({ before, after, items }: MarginMove): string {
  return `${items > 1 ? '平均毛利' : '毛利'} ${before}% → ${after}%`
}

export type AdjustEffect = { text: string; warning: boolean }

export function adjustEffect(purpose: AdjustPurpose, changes: CatalogPriceChange[]): AdjustEffect | null {
  if (changes.length === 0) {
    return null
  }
  const move = marginMove(changes)
  const margin = move ? marginText(move) : ''
  if (purpose === 'price') {
    const unknown = changes.filter(({ oldCost }) => oldCost === 0).length
    return {
      text: [`只改售價，成本維持原本的數字。${margin && `${margin}，前提是廠商沒漲價。`}`, unknown > 0 && `${unknown} 項沒填成本，算不出毛利。`, '廠商也漲價的話，請選「廠商漲價」。'].filter(Boolean).join(''),
      warning: false,
    }
  }
  if (changes.some(({ oldPrice, newPrice }) => oldPrice !== newPrice)) {
    return { text: `成本和售價一起調。${margin && `${margin}。`}`, warning: false }
  }
  const less = move !== null && move.after < move.before
  return { text: `售價不變，${margin || '沒定價的算不出毛利'}${less ? '，每賣一項都少賺' : ''}。`, warning: less }
}

export function adjustmentText({ items, prices, costs }: Pick<CatalogAdjustment, 'items' | 'prices' | 'costs'>): string {
  return `調了 ${items} 項${prices && costs ? '的成本和售價' : costs ? '成本，售價沒有動' : '售價，成本沒有動'}`
}

const namedAtMost = 3

export function undoneText({ restored, kept }: UndoneCatalogAdjustment): string {
  const names = kept.slice(0, namedAtMost).map((name) => `「${name}」`).join('、')
  const left = kept.length > 0 ? `${names}${kept.length > namedAtMost ? `等 ${kept.length} 項` : ''}之後改過或刪了，維持現在的樣子。` : ''
  return `${restored.length > 0 ? `已把 ${restored.length} 項改回調價前的數字。` : '沒有項目可以改回去。'}${left}`
}
