import type { Estimate, EstimateRange } from '../api/types.ts'
import { quoteAmounts } from './tax.ts'
import { tradeKey } from './tradeKey.ts'

export type ComparedState = 'below' | 'within' | 'above' | 'missing'

export type ComparedGroup = EstimateRange & { name: string; amount: number; state: ComparedState }

export type EstimateComparison = {
  version: number
  seenByClient: boolean
  range: EstimateRange
  amount: number
  taxIncluded: boolean
  taxDiffers: boolean
  over: number
  under: number
  groups: ComparedGroup[]
  extras: { name: string; amount: number; excluded: boolean }[]
}

type QuotedAmounts = { items: { trade: string; amount: number }[]; discount: number; taxRate: number }

const otherTrade = '其他'

function amountsByTrade(items: QuotedAmounts['items']): Map<string, { name: string; amount: number }> {
  const groups = new Map<string, { name: string; amount: number }>()
  for (const item of items) {
    const name = item.trade.trim() || otherTrade
    const key = tradeKey(name)
    const group = groups.get(key) ?? { name, amount: 0 }
    groups.set(key, { ...group, amount: group.amount + item.amount })
  }
  return groups
}

function stateOf(amount: number, { low, high }: EstimateRange): ComparedState {
  if (amount === 0) {
    return 'missing'
  }
  if (amount > high) {
    return 'above'
  }
  return amount < low ? 'below' : 'within'
}

export function estimateToCompare(estimates: Estimate[]): Estimate | null {
  const priced = estimates.filter((estimate) => estimate.total.high > 0)
  return priced.find((estimate) => estimate.givenAt) ?? priced[0] ?? null
}

export function estimateSeenBefore(estimates: Estimate[], quoteSentAt: string | null): Estimate | null {
  const limit = quoteSentAt ? Date.parse(quoteSentAt) : Infinity
  return estimates.find((estimate) => estimate.givenAt && estimate.shareToken && Date.parse(estimate.givenAt) <= limit) ?? null
}

export function compareWithEstimate(estimate: Estimate, quote: QuotedAmounts): EstimateComparison | null {
  const quoted = amountsByTrade(quote.items)
  const subtotal = quote.items.reduce((sum, item) => sum + item.amount, 0)
  if (subtotal <= 0) {
    return null
  }
  const taxDiffers = estimate.taxRate !== quote.taxRate
  const range = taxDiffers ? estimate.subtotal : estimate.total
  const amount = quoteAmounts(subtotal, quote.discount, taxDiffers ? 0 : quote.taxRate).total
  const included = estimate.lines.filter((line) => line.included)
  const amountOf = (name: string) => quoted.get(tradeKey(name))?.amount ?? 0
  return {
    version: estimate.version,
    seenByClient: Boolean(estimate.givenAt),
    range,
    amount,
    taxIncluded: !taxDiffers && quote.taxRate > 0,
    taxDiffers,
    over: Math.max(amount - range.high, 0),
    under: Math.max(range.low - amount, 0),
    groups: included.map(({ name, low, high }) => ({ name, low, high, amount: amountOf(name), state: stateOf(amountOf(name), { low, high }) })),
    extras: [...quoted]
      .filter(([key, group]) => group.amount !== 0 && !included.some((line) => tradeKey(line.name) === key))
      .map(([key, group]) => ({ ...group, excluded: estimate.lines.some((line) => !line.included && tradeKey(line.name) === key) })),
  }
}
