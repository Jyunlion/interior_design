import type { LaterItemInput } from '../api/types.ts'
import { lineAmount, parseMoney, parseQuantity } from './format.ts'
import { draftAmount, isUntouchedBlank, itemProblem, sectionOf, toLineItems, type DraftItem, type ItemProblem } from './items.ts'
import { knownMargin, type KnownMargin } from './knownMargin.ts'
import { adjustPrice } from './priceAdjust.ts'
import { randomKey } from './randomKey.ts'
import { businessTax, quoteAmounts } from './tax.ts'

export type CostAnswer = 'same-rate' | 'unknown' | 'typed'

export type CutCostAnswer = Exclude<CostAnswer, 'typed'>

export type TrialChange = { how: 'change'; quantity: string; unitPrice: string; unitCost: string; brandModel: string; cost?: CostAnswer }

export type TrialEdit = { how: 'drop' } | { how: 'later' } | TrialChange

export type QuoteTrial = {
  id: string
  target: number
  edits: Record<string, TrialEdit>
  cuts: Record<string, number>
  cutCosts?: Record<string, CutCostAnswer>
  discount: string | null
}

export type TrialBase = { drafts: DraftItem[]; discount: number; taxRate: number; designCredit: number }

export type TrialLine = { key: string; item: DraftItem; before: number; edit?: TrialEdit; cut: number; result: DraftItem | null; after: number; problem: ItemProblem | null }

export type TrialSection = { section: string; lines: TrialLine[]; before: number; after: number; cut: number }

export type TrialStepKind = 'drop' | 'later' | 'change' | 'cut' | 'discount'

export type TrialStep = { kind: TrialStepKind; count: number; saved: number }

type Amounts = ReturnType<typeof quoteAmounts>

export type TrialResult = {
  lines: TrialLine[]
  sections: TrialSection[]
  before: Amounts
  after: Amounts
  steps: TrialStep[]
  margin: { before: KnownMargin; after: KnownMargin }
  problem: string
  gone: number
}

export const maxTradeCut = 50

export function newTrial(target: number): QuoteTrial {
  return { id: randomKey(), target, edits: {}, cuts: {}, discount: null }
}

export function trialTouched({ edits, cuts, discount }: QuoteTrial): boolean {
  return Object.keys(edits).length > 0 || Object.keys(cuts).length > 0 || discount !== null
}

function sameLine(item: DraftItem): string {
  return [sectionOf(item), item.name.trim(), item.space?.trim() ?? ''].join('|')
}

function keyedLines(drafts: DraftItem[]): { key: string; item: DraftItem }[] {
  const seen = new Map<string, number>()
  return drafts.map((item) => {
    const name = sameLine(item)
    const nth = (seen.get(name) ?? 0) + 1
    seen.set(name, nth)
    return { key: `${name}|${nth}`, item }
  })
}

const priceOf = ({ unitPrice }: Pick<DraftItem, 'unitPrice'>) => parseMoney(unitPrice) ?? 0

function knownCostOf(item: DraftItem): number {
  return item.unitCost?.trim() ? (parseMoney(item.unitCost) ?? 0) : 0
}

export function costAtSameRate(item: DraftItem, unitPrice: number): number | null {
  const [cost, price] = [knownCostOf(item), priceOf(item)]
  return cost > 0 && price > 0 && unitPrice > 0 ? Math.max(Math.floor((2 * cost * unitPrice + price) / (2 * price)), 1) : null
}

function answeredCost(item: DraftItem, unitPrice: number, answer: CostAnswer | undefined): string {
  return answer === 'same-rate' ? String(costAtSameRate(item, unitPrice) ?? '') : ''
}

export function priceMoved(item: DraftItem, { unitPrice }: Pick<TrialChange, 'unitPrice'>): boolean {
  return priceOf({ unitPrice }) !== priceOf(item)
}

export function changedCost(item: DraftItem, change: TrialChange): string {
  if (change.cost === 'typed') {
    return change.unitCost
  }
  return priceMoved(item, change) ? answeredCost(item, priceOf(change), change.cost) : (item.unitCost ?? '')
}

export function lostCosts({ lines }: Pick<TrialResult, 'lines'>): number {
  return lines.filter(({ item, result }) => result && knownCostOf(item) > 0 && knownCostOf(result) === 0).length
}

function cutPrice(item: DraftItem, cut: number, answer?: CutCostAnswer): DraftItem {
  const price = priceOf(item)
  const lower = adjustPrice(price, { mode: 'percent', value: -cut }).price
  if (lower === price) {
    return item
  }
  return { ...item, unitPrice: String(lower), ...(answer ? { unitCost: answeredCost(item, lower, answer) } : {}) }
}

function tried(item: DraftItem, edit: TrialEdit | undefined, cut: number, cutCost?: CutCostAnswer): Pick<TrialLine, 'result' | 'problem'> {
  if (edit?.how === 'drop' || edit?.how === 'later') {
    return { result: null, problem: null }
  }
  if (!edit) {
    return { result: cut > 0 ? cutPrice(item, cut, cutCost) : item, problem: null }
  }
  const { quantity, unitPrice, brandModel } = edit
  const changed = { ...item, quantity: quantity.trim(), unitPrice, unitCost: changedCost(item, edit), brandModel }
  const problem = unitPrice.trim() || !item.unitPrice.trim() ? itemProblem({ ...changed, unitPrice: unitPrice.trim() || '0' }) : { field: 'unitPrice' as const, message: '：填單價' }
  return problem ? { result: item, problem } : { result: changed, problem: null }
}

export function tryQuote(base: TrialBase, trial: QuoteTrial): TrialResult {
  const lines = keyedLines(base.drafts)
    .filter(({ item }) => !isUntouchedBlank(item))
    .map(({ key, item }): TrialLine => {
      const edit = trial.edits[key]
      const cut = trial.cuts[sectionOf(item)] ?? 0
      const { result, problem } = tried(item, edit, cut, trial.cutCosts?.[sectionOf(item)])
      return { key, item, before: draftAmount(item), edit, cut, result, after: result ? draftAmount(result) : 0, problem }
    })
  const typedDiscount = trial.discount === null ? base.discount : trial.discount.trim() ? parseMoney(trial.discount) : 0
  const discount = typedDiscount !== null && typedDiscount >= 0 ? typedDiscount : base.discount
  const amountsOf = (subtotal: number, off: number) => quoteAmounts(subtotal, off, base.taxRate, base.designCredit)
  const subtotal = lines.reduce((sum, { before }) => sum + before, 0)
  const before = amountsOf(subtotal, base.discount)

  const steps: TrialStep[] = []
  let left = subtotal
  let reached = before
  const step = (kind: TrialStepKind, count: number, next: Amounts) => {
    if (count > 0) {
      steps.push({ kind, count, saved: reached.total - next.total })
      reached = next
    }
  }
  for (const kind of ['drop', 'later', 'change', 'cut'] as const) {
    const changed = lines.filter((line) => line.after !== line.before && (line.edit ? line.edit.how === kind : kind === 'cut'))
    left -= changed.reduce((sum, line) => sum + line.before - line.after, 0)
    step(kind, changed.length, amountsOf(left, base.discount))
  }
  step('discount', discount === base.discount ? 0 : 1, amountsOf(left, discount))

  const kept = lines.flatMap(({ result }) => (result ? [result] : []))
  const keys = new Set(lines.map(({ key }) => key))
  return {
    lines,
    sections: trialSections(lines, trial.cuts),
    before,
    after: reached,
    steps,
    margin: {
      before: knownMargin(lines.map(({ item }) => item), before.discount + before.designCredit),
      after: knownMargin(kept, reached.discount + reached.designCredit),
    },
    problem: trialProblem(lines, kept, typedDiscount, reached),
    gone: Object.keys(trial.edits).filter((key) => !keys.has(key)).length,
  }
}

function trialProblem(lines: TrialLine[], kept: DraftItem[], discount: number | null, { subtotal }: Amounts): string {
  const wrong = lines.find(({ problem }) => problem)
  if (wrong) {
    return `「${wrong.item.name.trim()}」的${wrong.problem?.field === 'unitCost' ? '成本' : '數量或單價'}還沒填好`
  }
  if (kept.length === 0) {
    return '至少要留一項'
  }
  if (discount === null || discount < 0) {
    return '折讓請填整數金額'
  }
  return discount > subtotal ? '折讓比留下的項目還多' : ''
}

function trialSections(lines: TrialLine[], cuts: Record<string, number>): TrialSection[] {
  const sections: TrialSection[] = []
  for (const line of lines) {
    const section = sectionOf(line.item)
    let group = sections.find((candidate) => candidate.section === section)
    if (!group) {
      group = { section, lines: [], before: 0, after: 0, cut: cuts[section] ?? 0 }
      sections.push(group)
    }
    group.lines.push(line)
    group.before += line.before
    group.after += line.after
  }
  for (const group of sections) {
    group.lines.sort((a, b) => b.before - a.before)
  }
  return sections.sort((a, b) => b.before - a.before)
}

export function withTax(amount: number, taxRate: number): number {
  return amount + businessTax(amount, taxRate)
}

export function lineMargin(item: DraftItem | null): number | null {
  if (!item) {
    return 0
  }
  const cost = item.unitCost?.trim() ? parseMoney(item.unitCost) : null
  return cost ? draftAmount(item) - lineAmount(parseQuantity(item.quantity) ?? 0, cost) : null
}

export function marginChange({ item, result }: Pick<TrialLine, 'item' | 'result'>): number | null {
  const [before, after] = [lineMargin(item), lineMargin(result)]
  return before === null || after === null ? null : after - before
}

function mostTaxable(target: number, taxRate: number): number {
  let taxable = Math.floor((target * 100) / (100 + taxRate))
  while (withTax(taxable + 1, taxRate) <= target) {
    taxable++
  }
  while (taxable > 0 && withTax(taxable, taxRate) > target) {
    taxable--
  }
  return taxable
}

export function discountToFit({ after }: TrialResult, target: number, taxRate: number): number {
  const taxable = after.subtotal - after.discount - after.designCredit
  return after.discount + Math.max(taxable - mostTaxable(target, taxRate), 0)
}

export function withEdit(trial: QuoteTrial, key: string, edit: TrialEdit | null): QuoteTrial {
  const { [key]: _, ...others } = trial.edits
  return { ...trial, edits: edit ? { ...others, [key]: edit } : others }
}

export function withCut(trial: QuoteTrial, section: string, percent: number): QuoteTrial {
  const { [section]: _, ...others } = trial.cuts
  return { ...trial, cuts: percent > 0 ? { ...others, [section]: percent } : others }
}

export function withCutCost(trial: QuoteTrial, section: string, answer: CutCostAnswer | null): QuoteTrial {
  const { [section]: _, ...others } = trial.cutCosts ?? {}
  return { ...trial, cutCosts: answer ? { ...others, [section]: answer } : others }
}

export function changeOf(item: DraftItem): TrialChange {
  return { how: 'change', quantity: item.quantity, unitPrice: item.unitPrice, unitCost: item.unitCost ?? '', brandModel: item.brandModel }
}

export function triedDrafts(base: TrialBase, trial: QuoteTrial): DraftItem[] {
  const results = new Map(tryQuote(base, trial).lines.map(({ item, result }) => [item, result]))
  return base.drafts.flatMap((item) => (results.has(item) ? (results.get(item) ?? []) : [item]))
}

export function postponedItems({ lines }: TrialResult, trial: QuoteTrial): LaterItemInput[] {
  const kept = lines.flatMap(({ item, result }) => (result ? [sameLine(item)] : []))
  return lines
    .filter(({ edit }) => edit?.how === 'later')
    .flatMap(({ item }, index) => {
      const priced = { ...item, quantity: item.quantity.trim() || '1', unitPrice: item.unitPrice.trim() || '0' }
      return toLineItems([priced]).items.map((line) => ({ key: `${trial.id}-${index + 1}`, left: kept.filter((name) => name === sameLine(item)).length, item: line }))
    })
}
