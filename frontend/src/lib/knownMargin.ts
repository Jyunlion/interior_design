import { expectedMargin, type ExpectedMargin } from './expenses.ts'
import { lineAmount, parseMoney, parseQuantity } from './format.ts'
import { draftMargin, isUnpriced, type DraftItem, type DraftMargin } from './items.ts'
import { grossMargin } from './profitDrop.ts'

export type KnownMargin = { revenue: number; cost: number; items: number }

export type QuoteMarginFigures = DraftMargin & { margin: ExpectedMargin | null; known: { items: number; percent: number } | null }

function shareOf(discount: number, part: number, whole: number): number {
  return part === whole ? discount : whole > 0 && part > 0 ? Math.floor((2 * discount * part + whole) / (2 * whole)) : 0
}

export function knownMargin(drafts: DraftItem[], discount = 0): KnownMargin {
  let [revenue, whole, cost, items] = [0, 0, 0, 0]
  for (const draft of drafts.filter((item) => !isUnpriced(item))) {
    const quantity = (parseQuantity(draft.quantity) ?? 0) * (draft.deduction ? -1 : 1)
    const amount = lineAmount(quantity, parseMoney(draft.unitPrice) ?? 0)
    const unitCost = draft.unitCost?.trim() ? (parseMoney(draft.unitCost) ?? 0) : 0
    whole += amount
    if (unitCost === 0 && amount > 0) {
      continue
    }
    revenue += amount
    cost += lineAmount(quantity, unitCost)
    items += unitCost > 0 ? 1 : 0
  }
  return { revenue: revenue - shareOf(discount, revenue, whole), cost, items }
}

export function quoteMargin(drafts: DraftItem[], discount: number): QuoteMarginFigures {
  const figures = draftMargin(drafts, discount)
  const { revenue, cost, missingCost, unpriced } = figures
  const soFar = expectedMargin(revenue, cost, missingCost > 0)
  const margin = unpriced > 0 && soFar && soFar.amount < 0 ? null : soFar
  const part = missingCost > 0 && margin ? knownMargin(drafts, discount) : null
  const percent = part && grossMargin(part.revenue, part.cost).percent
  return { ...figures, margin, known: part && percent !== null ? { items: part.items, percent } : null }
}

export function lowestPercent({ margin, known }: QuoteMarginFigures): number {
  return Math.min(margin?.percent ?? Infinity, known?.percent ?? Infinity)
}

export function knownMarginText({ known }: QuoteMarginFigures): string {
  return known ? `只算填了成本的 ${known.items} 項，毛利 ${known.percent}%` : ''
}
