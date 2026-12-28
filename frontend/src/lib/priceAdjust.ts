import { productKey, usualCostOf, usualPriceOf, type DraftItem } from './items.ts'
import { parseMoney, parseWholeNumber } from './format.ts'

export type PriceAdjustMode = 'percent' | 'amount'

export type PriceAdjustDirection = 'up' | 'down'

export type PriceAdjustSettings = {
  trades: string[]
  mode: PriceAdjustMode
  direction: PriceAdjustDirection
  value: string
  includeCost: boolean
}

export type PriceAdjustRule = { mode: PriceAdjustMode; value: number }

export type PriceChange = {
  key: string
  label: string
  oldPrice: number
  newPrice: number
  oldCost: number
  newCost: number
  clamped: boolean
}

export const MIN_PERCENT = -50
export const MAX_PERCENT = 100
export const MAX_AMOUNT = 1_000_000
const TEN_DOLLAR_ROUNDING_FROM = 1000

export const defaultPriceAdjustSettings: PriceAdjustSettings = { trades: [], mode: 'percent', direction: 'up', value: '', includeCost: false }

function roundDiv(numerator: number, denominator: number): number {
  return Math.floor((numerator + denominator / 2) / denominator)
}

export function adjustPrice(price: number, rule: PriceAdjustRule): { price: number; clamped: boolean } {
  if (price <= 0 || rule.value === 0) {
    return { price, clamped: false }
  }
  if (rule.mode === 'amount') {
    const adjusted = price + rule.value
    return adjusted < 0 ? { price: 0, clamped: true } : { price: adjusted, clamped: false }
  }
  const scaled = price * (100 + rule.value)
  if (scaled >= TEN_DOLLAR_ROUNDING_FROM * 100) {
    return { price: roundDiv(scaled, 1000) * 10, clamped: false }
  }
  return { price: roundDiv(scaled, 100), clamped: false }
}

export function typedAdjustment(text: string): Partial<Pick<PriceAdjustSettings, 'direction'>> & Pick<PriceAdjustSettings, 'value'> {
  const sign = /^\s*([-－+＋])/.exec(text)
  if (!sign) {
    return { value: text }
  }
  return { direction: /[-－]/.test(sign[1]) ? 'down' : 'up', value: text.slice(sign[0].length) }
}

export function parseRule(settings: PriceAdjustSettings): { rule: PriceAdjustRule | null; problem: string } {
  const text = settings.value.trim().replace(/^[+＋]/, '').replace(/[%％]$/, '')
  if (!text) {
    return { rule: null, problem: '' }
  }
  const typed = settings.mode === 'percent' ? parseWholeNumber(text) : parseMoney(text)
  const value = typed !== null && settings.direction === 'down' ? -Math.abs(typed) : typed
  if (settings.mode === 'percent') {
    if (value === null || value < MIN_PERCENT || value > MAX_PERCENT) {
      return { rule: null, problem: `百分比請填整數，調高最多 ${MAX_PERCENT}%，調低最多 ${-MIN_PERCENT}%` }
    }
  } else if (value === null || Math.abs(value) > MAX_AMOUNT) {
    return { rule: null, problem: '金額請填 100 萬元以內的整數' }
  }
  if (value === 0) {
    return { rule: null, problem: '' }
  }
  return { rule: { mode: settings.mode, value }, problem: '' }
}

export function draftTrades(drafts: DraftItem[]): string[] {
  const trades = drafts.filter((item) => (parseMoney(item.unitPrice) ?? 0) > 0).map((item) => item.trade.trim())
  return [...new Set(trades)].sort()
}

export function adjustDrafts(drafts: DraftItem[], settings: PriceAdjustSettings, rule: PriceAdjustRule): { drafts: DraftItem[]; changes: PriceChange[] } {
  const changes: PriceChange[] = []
  const adjusted = drafts.map((item) => {
    if (settings.trades.length > 0 && !settings.trades.includes(item.trade.trim())) {
      return item
    }
    const oldPrice = parseMoney(item.unitPrice) ?? 0
    const oldCost = item.unitCost?.trim() ? (parseMoney(item.unitCost) ?? 0) : 0
    const price = adjustPrice(oldPrice, rule)
    const cost = settings.includeCost ? adjustPrice(oldCost, rule) : { price: oldCost, clamped: false }
    if (price.price === oldPrice && cost.price === oldCost) {
      return item
    }
    changes.push({ key: item.key, label: item.name.trim() || '未命名項目', oldPrice, newPrice: price.price, oldCost, newCost: cost.price, clamped: price.clamped || cost.clamped })
    return {
      ...item,
      unitPrice: String(price.price),
      ...(price.price < oldPrice ? { usual: { price: usualPriceOf(item) || oldPrice, of: productKey(item) } } : {}),
      ...(cost.price !== oldCost ? { unitCost: String(cost.price) } : {}),
      ...(cost.price < oldCost ? { usualCost: { cost: usualCostOf(item) || oldCost, guess: String(cost.price) } } : {}),
    }
  })
  return { drafts: adjusted, changes }
}

export function tradeLabel(trade: string): string {
  return trade || '未分工種'
}
