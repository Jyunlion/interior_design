import type { CatalogItem } from '../api/types.ts'
import { normalizedName } from './catalogSuggestions.ts'
import { foldText } from './clientList.ts'
import type { ChangeOrderDraft } from './drafts.ts'
import { formatQuantity, lineAmount, parseMoney, parseQuantity } from './format.ts'
import { appendReplacingBlanks, blankItem, fromCatalog, type DraftItem } from './items.ts'

export type ListCount = { kind: string; unit: string; count: number; spaces: { space: string; count: number }[] }

export type ListedForQuote = { counts: ListCount[]; note: string }

export type QuoteChange = { key: string; kind: string; unit: string; before: number; now: number; quoted: string; next: string }

export type QuoteSetting = { picked?: boolean; quantity?: string; price?: string; optionId?: number; reuse?: boolean }

export type QuotePlan = {
  count: ListCount
  options: CatalogItem[]
  option: CatalogItem | null
  picked: boolean
  linked: boolean
  target: DraftItem | null
  existing: DraftItem[]
  reuse: boolean
  quantity: string
  price: string
  amount: number
}

export type Rounding = { label: string; round: (count: number) => string }

export type QuoteList = {
  field: 'outlet' | 'cabinet'
  name: string
  changeTitle: string
  sheetParam: string
  roundings: Rounding[]
  roundingHint?: string
  unitOf: (kind: string) => string
  tradeOf: (kind: string) => string
  sameWorkTrade: (trade: string, kind: string) => boolean
  options: (kind: string, catalog: CatalogItem[]) => CatalogItem[]
  countText: (count: Pick<ListCount, 'kind' | 'count' | 'unit'>) => string
  spacesText: (count: ListCount) => string
  changeText: (change: QuoteChange) => string
  changeOrderLine: (change: QuoteChange) => string
  load: (caseId: number) => Promise<ListedForQuote>
}

export const withoutCatalog = 0

function sourceOf(list: QuoteList, item: DraftItem) {
  return item[list.field]
}

function withSource(list: QuoteList, item: DraftItem, kind: string, count: number): DraftItem {
  return { ...item, [list.field]: { kind, count } }
}

function comesFrom(list: QuoteList, item: DraftItem, kind: string): boolean {
  const source = sourceOf(list, item)
  return source !== undefined && foldText(source.kind) === foldText(kind)
}

function nextQuantity({ roundings }: QuoteList, before: number, quoted: string, now: number): string {
  const used = roundings.find(({ round }) => parseQuantity(round(before)) === parseQuantity(quoted)) ?? roundings[0]
  return used.round(now)
}

export function changesSince(list: QuoteList, items: DraftItem[], counts: ListCount[]): QuoteChange[] {
  return items.flatMap((item) => {
    const source = sourceOf(list, item)
    if (!source) {
      return []
    }
    const { kind, count: before } = source
    const now = counts.find((counted) => foldText(counted.kind) === foldText(kind))?.count ?? 0
    const next = now === 0 ? '0' : nextQuantity(list, before, item.quantity, now)
    const settled = before === now || parseQuantity(item.quantity) === parseQuantity(next)
    return settled ? [] : [{ key: item.key, kind, unit: item.unit.trim() || list.unitOf(kind), before, now, quoted: item.quantity.trim(), next }]
  })
}

export function applyChanges(list: QuoteList, items: DraftItem[], changes: QuoteChange[]): DraftItem[] {
  return items.flatMap((item) => {
    const change = changes.find(({ key }) => key === item.key)
    if (!change) {
      return [item]
    }
    return change.now === 0 ? [] : [withSource(list, { ...item, quantity: change.next }, change.kind, change.now)]
  })
}

export function keepQuoted(list: QuoteList, items: DraftItem[], changes: QuoteChange[]): DraftItem[] {
  return items.map((item) => {
    const change = changes.find(({ key }) => key === item.key)
    return change ? withSource(list, item, change.kind, change.now) : item
  })
}

export function missingFrom(list: QuoteList, items: DraftItem[], counts: ListCount[]): ListCount[] {
  return counts.filter(({ kind }) => !items.some((item) => comesFrom(list, item, kind)))
}

export function hasLinesFrom(list: QuoteList, items: DraftItem[]): boolean {
  return items.some((item) => sourceOf(list, item) !== undefined)
}

function sameWork(list: QuoteList, item: DraftItem, kind: string, name: string): boolean {
  return !item.deduction && !item.outlet && !item.cabinet && list.sameWorkTrade(item.trade, kind) && normalizedName(item.name) === normalizedName(name)
}

export function planFor(list: QuoteList, count: ListCount, setting: QuoteSetting, catalog: CatalogItem[], items: DraftItem[], rounding: Rounding = list.roundings[0]): QuotePlan {
  const options = list.options(count.kind, catalog)
  const option = setting.optionId === undefined ? (options[0] ?? null) : (options.find(({ id }) => id === setting.optionId) ?? null)
  const linked = items.find((item) => comesFrom(list, item, count.kind))
  const existing = linked ? [] : items.filter((item) => sameWork(list, item, count.kind, count.kind) || (option && sameWork(list, item, count.kind, option.name)))
  const unit = option?.unit ?? count.unit
  const reusable = existing.length === 1 && existing[0].unit.trim() === unit.trim() ? existing[0] : null
  const reuse = linked !== undefined || (reusable !== null && (setting.reuse ?? true))
  const target = linked ?? reusable
  const quantity = setting.quantity ?? rounding.round(count.count)
  const price = setting.price ?? (option && option.unitPrice > 0 ? String(option.unitPrice) : '')
  return {
    count,
    options,
    option,
    picked: setting.picked ?? (existing.length === 0 || reusable !== null),
    linked: linked !== undefined,
    target,
    existing,
    reuse,
    quantity,
    price,
    amount: lineAmount(parseQuantity(quantity) ?? 0, parseMoney(reuse && target ? target.unitPrice : price) ?? 0),
  }
}

export function planUnit({ option, count, reuse, target }: QuotePlan): string {
  return reuse && target ? target.unit : (option?.unit ?? count.unit)
}

export function planProblem({ count, quantity, price, reuse }: QuotePlan): string {
  const parsed = parseQuantity(quantity)
  if (parsed === null || parsed <= 0) {
    return `「${count.kind}」數量要大於 0`
  }
  const amount = price.trim() ? parseMoney(price) : 0
  return !reuse && (amount === null || amount < 0) ? `「${count.kind}」單價要是整數元，還不知道可以留空` : ''
}

function plannedLine(list: QuoteList, { count, option, quantity, price }: QuotePlan): DraftItem {
  const trade = list.tradeOf(count.kind)
  const base = option ? fromCatalog(option) : { ...blankItem(trade), name: count.kind, unit: count.unit }
  return withSource(list, { ...base, trade: base.trade.trim() || trade, quantity: formatQuantity(parseQuantity(quantity) ?? 0), unitPrice: price.trim() }, count.kind, count.count)
}

export function applyPlans(list: QuoteList, items: DraftItem[], plans: QuotePlan[]): DraftItem[] {
  const updates = new Map(plans.flatMap((plan) => (plan.reuse && plan.target ? [[plan.target.key, plan] as const] : [])))
  const updated = items.map((item) => {
    const plan = updates.get(item.key)
    return plan ? withSource(list, { ...item, quantity: formatQuantity(parseQuantity(plan.quantity) ?? 0) }, plan.count.kind, plan.count.count) : item
  })
  return appendReplacingBlanks(
    updated,
    plans.filter((plan) => !plan.reuse).map((plan) => plannedLine(list, plan)),
  )
}

export function planSummary(plans: QuotePlan[]): string {
  const updated = plans.filter((plan) => plan.reuse).length
  const added = plans.length - updated
  return [added > 0 ? `加入 ${added} 項` : '', updated > 0 ? `更新 ${updated} 項` : ''].filter(Boolean).join('、')
}

export function changeOrderFor(list: QuoteList, changes: QuoteChange[], missing: ListCount[]): ChangeOrderDraft {
  const lines = [...changes.map(list.changeOrderLine), ...missing.map((count) => `加 ${list.countText(count)}`)]
  return { title: list.changeTitle, reason: `${list.name}有調整：${lines.join('、')}` }
}
