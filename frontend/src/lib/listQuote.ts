import type { Aircon, Cabinet, CatalogItem, Door, Light, Outlet, SurfaceSchedule } from '../api/types.ts'
import { normalizedName } from './catalogSuggestions.ts'
import { foldText, wholeHome } from './clientList.ts'
import type { ChangeOrderDraft } from './drafts.ts'
import { formatQuantity, lineAmount, parseMoney, parseQuantity } from './format.ts'
import { insertInSiteOrder, blankItem, fromCatalog, type DraftItem, type ListQuoteSource } from './items.ts'

export type ListCount = { kind: string; unit: string; count: number; spaces: { space: string; room?: string; count: number; wastePercent?: number }[]; trade?: string }

export type ListRows = { aircons?: Aircon[]; doors?: Door[]; lights?: Light[]; outlets?: Outlet[]; cabinets?: Cabinet[]; surfaces?: SurfaceSchedule }

export type ListedForQuote = { counts: ListCount[]; note: string; rows?: ListRows }

export type QuoteChange = { key: string; kind: string; unit: string; before: number; now: number; quoted: string; next: string; detail: string; room: string; detailOnly: boolean }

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

export type Rounding = { label: string; round: (count: number, kind?: string) => string }

export type QuoteList = {
  field: 'outlet' | 'cabinet' | 'light' | 'door' | 'aircon' | 'surface'
  name: string
  changeTitle: string
  sheetParam: string
  roundings: Rounding[]
  roundingHint?: string
  unitOf: (kind: string) => string
  tradeOf: (count: ListCount) => string
  sameWorkTrade: (trade: string, count: ListCount) => boolean
  options: (count: ListCount, catalog: CatalogItem[]) => CatalogItem[]
  detailFits?: (detail: string, source: Pick<ListCount, 'kind' | 'count'>) => boolean
  countText: (count: Pick<ListCount, 'kind' | 'count' | 'unit'>) => string
  spacesText: (count: ListCount) => string
  detailText: (count: ListCount) => string
  changeText: (change: QuoteChange) => string
  changeOrderLine: (change: QuoteChange) => string
  load: (caseId: number) => Promise<ListedForQuote>
}

export const withoutCatalog = 0

function sourceOf(list: QuoteList, item: DraftItem) {
  return item[list.field]
}

export function soleRoom({ spaces }: Pick<ListCount, 'spaces'>): string {
  const [first, ...others] = new Set(spaces.map(({ space, room = space }) => room.trim()))
  return !first || others.length > 0 || [wholeHome, '全屋'].includes(first) ? '' : first
}

function placedByList({ space = '' }: DraftItem, detail = ''): boolean {
  return space !== '' && detail !== '' && detail.split('、').every((part) => part.startsWith(space))
}

function withSource(list: QuoteList, item: DraftItem, source: ListQuoteSource, room: string): DraftItem {
  return { ...item, ...(placedByList(item, sourceOf(list, item)?.detail) ? { space: room } : {}), [list.field]: source }
}

function listedIn(detail: string): number {
  return [...detail.matchAll(/(\d+) (?:cm|處|迴|盞|樘|台)(?=、|$)/g)].reduce((sum, [, count]) => sum + Number(count), 0)
}

function hasOldDetail({ detailFits }: QuoteList, { kind, count, detail }: ListQuoteSource, current: string): boolean {
  return detail !== undefined && detail !== current && (detailFits ? detailFits(detail, { kind, count }) : listedIn(detail) === count)
}

function comesFrom(list: QuoteList, item: DraftItem, kind: string): boolean {
  const source = sourceOf(list, item)
  return source !== undefined && foldText(source.kind) === foldText(kind)
}

function nextQuantity({ roundings }: QuoteList, kind: string, before: number, quoted: string, now: number): string {
  const used = roundings.find(({ round }) => parseQuantity(round(before, kind)) === parseQuantity(quoted)) ?? roundings[0]
  return used.round(now, kind)
}

export function changesSince(list: QuoteList, items: DraftItem[], counts: ListCount[]): QuoteChange[] {
  return items.flatMap((item): QuoteChange[] => {
    const source = sourceOf(list, item)
    if (!source) {
      return []
    }
    const { kind, count: before } = source
    const counted = counts.find((listed) => foldText(listed.kind) === foldText(kind))
    const now = counted?.count ?? 0
    const detail = counted ? list.detailText(counted) : ''
    const next = now === 0 ? '0' : nextQuantity(list, kind, before, item.quantity, now)
    const settled = before === now || parseQuantity(item.quantity) === parseQuantity(next)
    const change = { key: item.key, kind, unit: item.unit.trim() || list.unitOf(kind), before, now, quoted: item.quantity.trim(), detail, room: counted ? soleRoom(counted) : '' }
    if (settled) {
      return counted && hasOldDetail(list, source, detail) ? [{ ...change, next: item.quantity, detailOnly: true }] : []
    }
    return [{ ...change, next, detailOnly: false }]
  })
}

export function applyChanges(list: QuoteList, items: DraftItem[], changes: QuoteChange[]): DraftItem[] {
  return items.flatMap((item) => {
    const change = changes.find(({ key }) => key === item.key)
    if (!change) {
      return [item]
    }
    return change.now === 0 ? [] : [withSource(list, { ...item, quantity: change.next }, { kind: change.kind, count: change.now, detail: change.detail }, change.room)]
  })
}

export function keepQuoted(list: QuoteList, items: DraftItem[], changes: QuoteChange[]): DraftItem[] {
  return items.map((item) => {
    const change = changes.find(({ key }) => key === item.key)
    return change && !change.detailOnly ? withSource(list, item, { ...sourceOf(list, item), kind: change.kind, count: change.now }, item.space ?? '') : item
  })
}

export function missingFrom(list: QuoteList, items: DraftItem[], counts: ListCount[]): ListCount[] {
  return counts.filter(({ kind }) => !items.some((item) => comesFrom(list, item, kind)))
}

export function lacksDetail(list: QuoteList, item: DraftItem | null): boolean {
  return item !== null && sourceOf(list, item) !== undefined && !sourceOf(list, item)?.detail
}

export function hasLinesFrom(list: QuoteList, items: DraftItem[]): boolean {
  return items.some((item) => sourceOf(list, item) !== undefined)
}

function sameWork(list: QuoteList, item: DraftItem, count: ListCount, name: string): boolean {
  return !item.deduction && !item.outlet && !item.cabinet && !item.light && !item.door && !item.aircon && !item.surface && list.sameWorkTrade(item.trade, count) && normalizedName(item.name) === normalizedName(name)
}

export function planFor(list: QuoteList, count: ListCount, setting: QuoteSetting, catalog: CatalogItem[], items: DraftItem[], rounding: Rounding = list.roundings[0]): QuotePlan {
  const options = list.options(count, catalog)
  const option = setting.optionId === undefined ? (options[0] ?? null) : (options.find(({ id }) => id === setting.optionId) ?? null)
  const linked = items.find((item) => comesFrom(list, item, count.kind))
  const existing = linked ? [] : items.filter((item) => sameWork(list, item, count, count.kind) || (option && sameWork(list, item, count, option.name)))
  const unit = option?.unit ?? count.unit
  const reusable = existing.length === 1 && existing[0].unit.trim() === unit.trim() ? existing[0] : null
  const reuse = linked !== undefined || (reusable !== null && (setting.reuse ?? true))
  const target = linked ?? reusable
  const unchanged = linked !== undefined && sourceOf(list, linked)?.count === count.count
  const quantity = setting.quantity ?? (unchanged ? linked.quantity : rounding.round(count.count, count.kind))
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

export function plansFor(list: QuoteList, counts: ListCount[], settings: Record<string, QuoteSetting>, catalog: CatalogItem[], items: DraftItem[], rounding?: Rounding): QuotePlan[] {
  const claimed = new Set<string>()
  return counts.map((count) => {
    const plan = planFor(list, count, settings[count.kind] ?? {}, catalog, items.filter(({ key }) => !claimed.has(key)), rounding)
    if (plan.picked && plan.reuse && plan.target) {
      claimed.add(plan.target.key)
    }
    return plan
  })
}

export function planUnit({ option, count, reuse, target }: QuotePlan): string {
  return reuse && target ? target.unit : (option?.unit ?? count.unit)
}

export function planUnpriced({ reuse, target, price }: QuotePlan): boolean {
  return !(reuse && target ? target.unitPrice : price).trim()
}

export function planProblem({ count, quantity, price, reuse }: QuotePlan): string {
  const parsed = parseQuantity(quantity)
  if (parsed === null || parsed <= 0) {
    return `「${count.kind}」數量要大於 0`
  }
  const amount = price.trim() ? parseMoney(price) : 0
  return !reuse && (amount === null || amount < 0) ? `「${count.kind}」單價要是整數元，還不知道可以留空` : ''
}

function listedSource(list: QuoteList, count: ListCount): ListQuoteSource {
  return { kind: count.kind, count: count.count, detail: list.detailText(count) }
}

function plannedLine(list: QuoteList, { count, option, quantity, price }: QuotePlan): DraftItem {
  const trade = list.tradeOf(count)
  const base = option ? fromCatalog(option) : { ...blankItem(trade), name: count.kind, unit: count.unit }
  return withSource(list, { ...base, trade: base.trade.trim() || trade, quantity: formatQuantity(parseQuantity(quantity) ?? 0), unitPrice: price.trim(), ...(soleRoom(count) ? { space: soleRoom(count) } : {}) }, listedSource(list, count), '')
}

export function applyPlans(list: QuoteList, items: DraftItem[], plans: QuotePlan[]): DraftItem[] {
  const updates = new Map(plans.flatMap((plan) => (plan.reuse && plan.target ? [[plan.target.key, plan] as const] : [])))
  const updated = items.map((item) => {
    const plan = updates.get(item.key)
    return plan ? withSource(list, { ...item, quantity: formatQuantity(parseQuantity(plan.quantity) ?? 0) }, listedSource(list, plan.count), soleRoom(plan.count)) : item
  })
  return insertInSiteOrder(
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
