import type { OpenQuotePrices, PriceCheck, QuoteMarginFigures, RepricedLine } from '../api/priceCheck.ts'
import type { CatalogPriceChange, RepriceQuote } from '../api/types.ts'
import { expectedMargin, type ExpectedMargin } from './expenses.ts'
import { lineAmount, unbrokenMoney } from './format.ts'
import { grossMargin } from './profitDrop.ts'

type Prices = { price: number; cost: number }

const unchanged = ({ price, cost }: RepricedLine): Prices => ({ price, cost })

const onlyNewCost = ({ price, cost, newCost, ownCost }: RepricedLine): Prices => ({ price, cost: ownCost || cost === 0 ? cost : newCost })

export function linePrices(line: RepricedLine, replaceOwn: boolean): Prices {
  return {
    price: line.ownPrice && !replaceOwn ? line.price : line.newPrice,
    cost: line.ownCost && !replaceOwn ? line.cost : line.newCost,
  }
}

export const isOwn = (line: RepricedLine) => line.ownPrice || line.ownCost

export const follows = (line: RepricedLine) => {
  const { price, cost } = linePrices(line, false)
  return price !== line.price || cost !== line.cost
}

function marginWith({ margin, lines }: OpenQuotePrices, pricesOf: (line: RepricedLine) => Prices): QuoteMarginFigures {
  return lines.reduce((sum, line) => {
    const { price, cost } = pricesOf(line)
    const amount = lineAmount(line.quantityMilli, price)
    const oldAmount = lineAmount(line.quantityMilli, line.price)
    return {
      revenue: sum.revenue + amount - oldAmount,
      cost: sum.cost + lineAmount(line.quantityMilli, cost) - lineAmount(line.quantityMilli, line.cost),
      missingCost: sum.missingCost + Number(cost === 0 && amount > 0) - Number(line.cost === 0 && oldAmount > 0),
    }
  }, margin)
}

export type MarginStep = { label: string; figures: QuoteMarginFigures; margin: ExpectedMargin }

function marginStep(label: string, figures: QuoteMarginFigures): MarginStep[] {
  const margin = expectedMargin(figures.revenue, figures.cost, figures.missingCost > 0)
  return margin ? [{ label, figures, margin }] : []
}

const sameFigures = (a: QuoteMarginFigures, b: QuoteMarginFigures) => a.revenue === b.revenue && a.cost === b.cost

export function marginSteps(quote: OpenQuotePrices, replaced: (line: RepricedLine) => boolean): MarginStep[] {
  const kept = marginWith(quote, onlyNewCost)
  const updated = marginWith(quote, (line) => linePrices(line, replaced(line)))
  const updates = quote.status === 'draft' && !sameFigures(updated, kept)
  return [
    ...marginStep('原本', marginWith(quote, unchanged)),
    ...(sameFigures(kept, quote.margin) ? [] : marginStep(updates ? '不更新' : '照新成本', kept)),
    ...(updates ? marginStep('更新後', updated) : []),
  ]
}

export function marginLoss(quote: OpenQuotePrices): number {
  return marginWith(quote, onlyNewCost).cost - quote.margin.cost
}

export function repriceOf(quote: OpenQuotePrices, replaced: (line: RepricedLine) => boolean): RepriceQuote {
  const lines = quote.lines.map((line) => ({ line, next: linePrices(line, replaced(line)) }))
  return {
    quoteId: quote.quoteId,
    lines: lines
      .filter(({ line, next }) => next.price !== line.price || next.cost !== line.cost)
      .map(({ line, next }) => ({ position: line.position, name: line.name, price: line.price, newPrice: next.price, cost: line.cost, newCost: next.cost })),
  }
}

export function undoOf({ quoteId, lines }: RepriceQuote): RepriceQuote {
  return { quoteId, lines: lines.map((line) => ({ ...line, price: line.newPrice, newPrice: line.price, cost: line.newCost, newCost: line.cost })) }
}

export function amountAdded(quote: OpenQuotePrices, { lines }: RepriceQuote): number {
  const quantities = new Map(quote.lines.map((line) => [line.position, line.quantityMilli]))
  return lines.reduce((sum, { position, price, newPrice }) => sum + lineAmount(quantities.get(position) ?? 0, newPrice) - lineAmount(quantities.get(position) ?? 0, price), 0)
}

export type ThinItem = { item: CatalogPriceChange; percent: number; enough: number }

export function thinItems({ items, targetPercent }: Pick<PriceCheck, 'items' | 'targetPercent'>): ThinItem[] {
  return items.flatMap((item) => {
    const { percent } = grossMargin(item.newPrice, item.newCost)
    const costOnly = item.newCost > item.oldCost && item.newPrice === item.oldPrice
    if (!costOnly || percent === null || percent >= targetPercent) {
      return []
    }
    const exact = (item.newCost * 100) / (100 - targetPercent)
    return [{ item, percent, enough: exact < 1000 ? Math.ceil(exact) : Math.ceil(exact / 10) * 10 }]
  })
}

export type PriceNews = { title: string; detail: string; action: string }

export function priceNews(check: PriceCheck): PriceNews | null {
  if (check.open.length > 0) {
    const loss = check.open.reduce((sum, quote) => sum + marginLoss(quote), 0)
    return { title: `還沒簽的 ${check.open.length} 份報價用到這些項目`, detail: loss > 0 ? `照新成本，毛利共少 ${unbrokenMoney(loss)}` : '報價上還是舊的價錢', action: '看報價' }
  }
  const thin = thinItems(check)
  if (thin.length > 0) {
    const [{ item, percent }] = thin
    return { title: thin.length > 1 ? `${thin.length} 項的毛利低於目標 ${check.targetPercent}%` : `「${item.name}」毛利剩 ${percent}%`, detail: '成本漲了，單價還沒動', action: '看單價' }
  }
  const lost = check.signed.reduce((sum, quote) => sum + quote.profit - quote.profitAfter, 0)
  return lost > 0 ? { title: `已簽的 ${check.signed.length} 案會少賺`, detail: `預估毛利共少 ${unbrokenMoney(lost)}`, action: '看影響' } : null
}
