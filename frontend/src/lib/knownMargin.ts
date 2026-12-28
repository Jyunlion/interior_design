import { isUnpriced, type DraftItem } from './items.ts'
import { lineAmount, parseMoney, parseQuantity } from './format.ts'

export type KnownMargin = { revenue: number; cost: number; items: number; missingCost: number; missingTrades: string[] }

function shareOf(discount: number, part: number, whole: number): number {
  return part === whole ? discount : whole > 0 && part > 0 ? Math.floor((2 * discount * part + whole) / (2 * whole)) : 0
}

export function knownMargin(drafts: DraftItem[], discount = 0): KnownMargin {
  let [revenue, whole, cost, items] = [0, 0, 0, 0]
  const missingTrades: string[] = []
  for (const draft of drafts.filter((item) => !isUnpriced(item))) {
    const quantity = (parseQuantity(draft.quantity) ?? 0) * (draft.deduction ? -1 : 1)
    const amount = lineAmount(quantity, parseMoney(draft.unitPrice) ?? 0)
    const unitCost = draft.unitCost?.trim() ? (parseMoney(draft.unitCost) ?? 0) : 0
    whole += amount
    if (unitCost === 0 && amount > 0) {
      missingTrades.push(draft.trade)
      continue
    }
    revenue += amount
    cost += lineAmount(quantity, unitCost)
    items += unitCost > 0 ? 1 : 0
  }
  return { revenue: revenue - shareOf(discount, revenue, whole), cost, items, missingCost: missingTrades.length, missingTrades }
}
