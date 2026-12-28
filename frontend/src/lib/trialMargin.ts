import { formatMoney, lineAmount, parseMoney, parseQuantity } from './format.ts'
import { draftAmount, isUnpriced, productKey, type DraftItem } from './items.ts'
import { quoteMargin, type QuoteMarginFigures } from './knownMargin.ts'

type Line = { item: DraftItem; result: DraftItem | null }

export type ProfitMove = { amount: number; atMost: boolean; assumesCost: boolean; known: boolean }

export type TrialMarginFigures = {
  before: QuoteMarginFigures
  after: QuoteMarginFigures
  assumed: QuoteMarginFigures
  costsAwaited: number
  move: ProfitMove
}

const costOf = ({ unitCost }: DraftItem) => (unitCost?.trim() ? (parseMoney(unitCost) ?? 0) : 0)
const quantityOf = ({ quantity }: DraftItem) => parseQuantity(quantity) ?? 0
const profitOf = (item: DraftItem, cost: number) => draftAmount(item) - lineAmount(quantityOf(item), cost)

const still: ProfitMove = { amount: 0, atMost: false, assumesCost: false, known: true }

export function awaitsCost({ item, result }: Line): boolean {
  return result !== null && costOf(item) > 0 && costOf(result) === 0
}

export function profitMove({ item, result }: Line): ProfitMove {
  const [cost, before] = [costOf(item), draftAmount(item)]
  if (!result) {
    return { ...still, amount: cost > 0 ? -profitOf(item, cost) : -before, atMost: cost === 0 && before > 0 }
  }
  const [newCost, after] = [costOf(result), draftAmount(result)]
  const more = quantityOf(result) - quantityOf(item)
  if (before === after && cost === newCost && more === 0) {
    return still
  }
  if (isUnpriced(item) || (cost === 0 && newCost === 0 && more > 0)) {
    return { ...still, known: false }
  }
  const [from, to] = [cost || newCost, newCost || cost]
  const priceMoved = parseMoney(item.unitPrice) !== parseMoney(result.unitPrice)
  return {
    ...still,
    amount: profitOf(result, to) - profitOf(item, from),
    atMost: to === 0 && more < 0,
    assumesCost: (newCost === 0 && priceMoved) || (cost === 0 && newCost > 0 && productKey(item) !== productKey(result)),
  }
}

function withDiscount(moves: ProfitMove[], discount: number): ProfitMove {
  return {
    amount: moves.reduce((sum, { amount }) => sum + amount, 0) - discount,
    atMost: moves.some(({ atMost }) => atMost),
    assumesCost: moves.some(({ assumesCost }) => assumesCost),
    known: moves.every(({ known }) => known),
  }
}

export function trialMargin(lines: Line[], discountBefore: number, discountAfter: number): TrialMarginFigures {
  const kept = lines.flatMap(({ result }) => (result ? [result] : []))
  const sameCosts = lines.flatMap((line) => (line.result ? [awaitsCost(line) ? { ...line.result, unitCost: line.item.unitCost } : line.result] : []))
  return {
    before: quoteMargin(lines.map(({ item }) => item), discountBefore),
    after: quoteMargin(kept, discountAfter),
    assumed: quoteMargin(sameCosts, discountAfter),
    costsAwaited: lines.filter(awaitsCost).length,
    move: withDiscount(lines.map(profitMove), discountAfter - discountBefore),
  }
}

export function profitMoveText({ amount, atMost, known }: ProfitMove): string {
  if (!known || amount === 0) {
    return ''
  }
  return amount < 0 ? `${atMost ? '最多' : ''}少賺 ${formatMoney(-amount)}` : `${atMost ? '至少' : ''}多賺 ${formatMoney(amount)}`
}

function outcomeText(before: number, after: number): string {
  if (after < 0) {
    return before >= 0 ? `會賠 ${formatMoney(-after)}` : after > before ? `少賠 ${formatMoney(after - before)}，還賠 ${formatMoney(-after)}` : `多賠 ${formatMoney(before - after)}，共賠 ${formatMoney(-after)}`
  }
  if (before < 0) {
    return after === 0 ? '就不賠了' : `就不賠了，賺 ${formatMoney(after)}`
  }
  return after < before ? `少賺 ${formatMoney(before - after)}，剩 ${formatMoney(after)}` : `多賺 ${formatMoney(after - before)}，共 ${formatMoney(after)}`
}

export function lineMarginText(line: Line): string {
  const { item, result } = line
  const move = profitMove(line)
  const cost = costOf(item)
  if (cost === 0) {
    if (result && costOf(result) > 0) {
      const after = profitOf(result, costOf(result))
      return after < 0 ? `調了之後會賠 ${formatMoney(-after)}` : `調了之後毛利 ${formatMoney(after)}`
    }
    const moved = profitMoveText(move)
    return `這項沒填成本，${moved ? `${result ? (move.assumesCost ? '成本沒變的話' : '調了之後') : '拿掉'}${moved}` : '算不出毛利'}`
  }
  const before = profitOf(item, cost)
  const start = before < 0 ? `這項原本賠 ${formatMoney(-before)}` : `這項毛利 ${formatMoney(before)}`
  if (!result) {
    return `${start}，${before < 0 ? '拿掉就不賠了' : `拿掉就少賺 ${formatMoney(before)}`}`
  }
  if (awaitsCost(line)) {
    return `${start}。新成本還不知道，成本沒變的話${outcomeText(before, before + move.amount)}`
  }
  return move.amount === 0 ? start : `${start}，調了之後${outcomeText(before, before + move.amount)}`
}
