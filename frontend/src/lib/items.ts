import type { CatalogItem, CrewCost, LineItem, LineItemView } from '../api/types.ts'
import { formatQuantity, lineAmount, parseMoney, parseQuantity } from './format.ts'
import { sameTrade, tradeKey as canonicalTrade } from './tradeKey.ts'
import { tradeKey } from './tradeGroups.ts'

export type ListQuoteSource = { kind: string; count: number; detail?: string }

export type DraftItem = {
  key: string
  trade: string
  name: string
  unit: string
  quantity: string
  unitPrice: string
  brandModel: string
  note: string
  deduction: boolean
  unitCost?: string
  selectionId?: number
  selectionPrice?: { delta: number; unitDelta: number; specBefore: string }
  space?: string
  outlet?: ListQuoteSource
  cabinet?: ListQuoteSource
  light?: ListQuoteSource
  door?: ListQuoteSource
  aircon?: ListQuoteSource
  surface?: ListQuoteSource
  usual?: { price: number; of: string }
  usualCost?: { cost: number; guess: string }
}

export function productKey({ name, unit, brandModel }: Pick<DraftItem, 'name' | 'unit' | 'brandModel'>): string {
  return [name, unit, brandModel].map((text) => text.trim()).join('|')
}

export function usualCostOf({ usualCost, unitCost }: DraftItem): number {
  return usualCost && usualCost.guess === unitCost ? usualCost.cost : 0
}

export function usualPriceOf(item: DraftItem): number {
  const { usual, unitPrice } = item
  return usual && usual.of === productKey(item) && usual.price > (parseMoney(unitPrice) ?? usual.price) ? usual.price : 0
}

let nextKey = 0

function newKey(): string {
  nextKey += 1
  return `item-${nextKey}`
}

function listSource({ listDetail }: LineItem, kind: string, count = 0): ListQuoteSource {
  return { kind, count, ...(listDetail ? { detail: listDetail } : {}) }
}

export function listDetailOf({ outlet, cabinet, light, door, aircon, surface }: Pick<DraftItem, 'outlet' | 'cabinet' | 'light' | 'door' | 'aircon' | 'surface'>): string {
  return outlet?.detail ?? cabinet?.detail ?? light?.detail ?? door?.detail ?? aircon?.detail ?? surface?.detail ?? ''
}

export function toDraftItems(items: LineItem[]): DraftItem[] {
  return items.map((item) => ({
    key: newKey(),
    trade: item.trade,
    name: item.name,
    unit: item.unit,
    quantity: formatQuantity(Math.abs(item.quantityMilli)),
    unitPrice: String(item.unitPrice),
    brandModel: item.brandModel,
    note: item.note,
    deduction: item.quantityMilli < 0,
    unitCost: item.unitCost ? String(item.unitCost) : '',
    ...(item.selectionId ? { selectionId: item.selectionId } : {}),
    ...(item.selectionDelta ? { selectionPrice: { delta: item.selectionDelta, unitDelta: item.selectionUnitDelta ?? 0, specBefore: item.selectionSpecBefore ?? '' } } : {}),
    ...(item.space ? { space: item.space } : {}),
    ...(item.outletKind ? { outlet: listSource(item, item.outletKind, item.outletCount) } : {}),
    ...(item.cabinetKind ? { cabinet: listSource(item, item.cabinetKind, item.cabinetWidthCm) } : {}),
    ...(item.doorKind ? { door: listSource(item, item.doorKind, item.doorCount) } : {}),
    ...(item.airconKind ? { aircon: listSource(item, item.airconKind, item.airconCount) } : {}),
    ...(item.lightKind ? { light: listSource(item, item.lightKind, item.lightAmount) } : {}),
    ...(item.surfaceKind ? { surface: listSource(item, item.surfaceKind, item.surfaceAmount) } : {}),
    ...(item.usualPrice ? { usual: { price: item.usualPrice, of: productKey(item) } } : {}),
    ...(item.usualCost ? { usualCost: { cost: item.usualCost, guess: String(item.unitCost) } } : {}),
  }))
}

export function blankItem(trade = ''): DraftItem {
  return { key: newKey(), trade, name: '', unit: '式', quantity: '1', unitPrice: '', brandModel: '', note: '', deduction: false }
}

export function crewCostItem({ trade, amount, unit, quantityMilli }: CrewCost, name: string): DraftItem {
  return { ...blankItem(trade), name, unit, quantity: quantityMilli > 0 ? formatQuantity(quantityMilli) : '', unitCost: String(amount) }
}

export const lumpSumUnit = '式'

export function itemToMeasure(item: Pick<DraftItem, 'trade' | 'name' | 'unit'>, unitPrice: number): DraftItem {
  return { ...blankItem(item.trade), name: item.name, unit: item.unit, quantity: item.unit.trim() === lumpSumUnit ? '1' : '', unitPrice: unitPrice > 0 ? String(unitPrice) : '' }
}

export const areaUnits = ['坪']

const notWholeAreaPattern = /拆|打除|牆|壁/

export function followsCaseArea(item: { name: string; unit: string }): boolean {
  return areaUnits.includes(item.unit.trim()) && !notWholeAreaPattern.test(item.name)
}

export function fromCatalog(item: CatalogItem, quantity = '1'): DraftItem {
  return {
    key: newKey(),
    trade: item.trade,
    name: item.name,
    unit: item.unit,
    quantity,
    unitPrice: item.unitPrice > 0 ? String(item.unitPrice) : '',
    brandModel: item.brandModel,
    note: '',
    deduction: false,
    unitCost: item.unitCost ? String(item.unitCost) : '',
  }
}

export type ItemField = 'name' | 'unit' | 'quantity' | 'unitPrice' | 'unitCost'

export type ItemProblem = { field: ItemField; message: string }

export function itemProblem(draft: DraftItem): ItemProblem | null {
  const missingName = !draft.name.trim()
  const missingUnit = !draft.unit.trim()
  if (missingName || missingUnit) {
    const missing = [missingName ? '名稱' : '', missingUnit ? '單位' : ''].filter(Boolean)
    return { field: missingName ? 'name' : 'unit', message: `缺${missing.join('與')}` }
  }
  const quantity = parseQuantity(draft.quantity)
  if (quantity === null || quantity <= 0) {
    return { field: 'quantity', message: '：數量要大於 0，最多三位小數' }
  }
  const unitPrice = parseMoney(draft.unitPrice)
  if (unitPrice === null || unitPrice < 0) {
    return { field: 'unitPrice', message: unitPrice === null ? '：單價要是整數元' : '：單價不收負數' }
  }
  const unitCost = draft.unitCost?.trim() ? parseMoney(draft.unitCost) : 0
  if (unitCost === null || unitCost < 0) {
    return { field: 'unitCost', message: '：成本單價要是整數元' }
  }
  return null
}

export type ConversionResult = { items: LineItem[]; error: string; invalid?: { key: string; field: ItemField } }

export function toLineItems(drafts: DraftItem[]): ConversionResult {
  for (const [index, draft] of clientOrder(drafts).entries()) {
    const problem = isUntouchedBlank(draft) ? null : itemProblem(draft)
    if (problem) {
      return { items: [], error: `第 ${index + 1} 項${problem.message}`, invalid: { key: draft.key, field: problem.field } }
    }
  }
  const items: LineItem[] = []
  for (const draft of drafts) {
    if (isUntouchedBlank(draft)) {
      continue
    }
    const unitCost = draft.unitCost?.trim() ? (parseMoney(draft.unitCost) ?? 0) : 0
    const quantity = parseQuantity(draft.quantity) ?? 0
    items.push({
      trade: draft.trade.trim(),
      name: draft.name.trim(),
      unit: draft.unit.trim(),
      quantityMilli: draft.deduction ? -quantity : quantity,
      unitPrice: parseMoney(draft.unitPrice) ?? 0,
      brandModel: draft.brandModel.trim(),
      note: draft.note.trim(),
      ...(unitCost > 0 ? { unitCost } : {}),
      ...(draft.selectionId ? { selectionId: draft.selectionId } : {}),
      ...(draft.selectionId && draft.selectionPrice ? { selectionDelta: draft.selectionPrice.delta, selectionUnitDelta: draft.selectionPrice.unitDelta, selectionSpecBefore: draft.selectionPrice.specBefore } : {}),
      ...(draft.space?.trim() ? { space: draft.space.trim() } : {}),
      ...(draft.outlet ? { outletKind: draft.outlet.kind, outletCount: draft.outlet.count } : {}),
      ...(draft.cabinet ? { cabinetKind: draft.cabinet.kind, cabinetWidthCm: draft.cabinet.count } : {}),
      ...(draft.door ? { doorKind: draft.door.kind, doorCount: draft.door.count } : {}),
      ...(draft.aircon ? { airconKind: draft.aircon.kind, airconCount: draft.aircon.count } : {}),
      ...(draft.light ? { lightKind: draft.light.kind, lightAmount: draft.light.count } : {}),
      ...(draft.surface ? { surfaceKind: draft.surface.kind, surfaceAmount: draft.surface.count } : {}),
      ...(listDetailOf(draft) ? { listDetail: listDetailOf(draft) } : {}),
      ...(usualPriceOf(draft) ? { usualPrice: usualPriceOf(draft) } : {}),
      ...(usualCostOf(draft) ? { usualCost: usualCostOf(draft) } : {}),
    })
  }
  return { items, error: '' }
}

export function toItemViews(drafts: DraftItem[]): LineItemView[] {
  return drafts
    .filter((draft) => !isUntouchedBlank(draft))
    .map((draft) => {
      const quantity = parseQuantity(draft.quantity) ?? 0
      return {
        trade: draft.trade.trim(),
        name: draft.name.trim(),
        unit: draft.unit.trim(),
        quantityMilli: draft.deduction ? -quantity : quantity,
        unitPrice: parseMoney(draft.unitPrice) ?? 0,
        brandModel: draft.brandModel.trim(),
        note: draft.note.trim(),
        space: draft.space?.trim(),
        listDetail: listDetailOf(draft),
        amount: draftAmount(draft),
      }
    })
}

export function draftAmount(draft: DraftItem): number {
  const quantity = parseQuantity(draft.quantity) ?? 0
  const unitPrice = parseMoney(draft.unitPrice) ?? 0
  return lineAmount(draft.deduction ? -quantity : quantity, unitPrice)
}

export function isUntouchedBlank(item: DraftItem): boolean {
  return !item.name.trim() && !item.unitPrice.trim() && !item.brandModel.trim() && !item.note.trim() && !item.unitCost?.trim()
}

export function isUnusedRow(item: DraftItem): boolean {
  return isUntouchedBlank(item) && item.quantity.trim() === '1' && item.unit.trim() === lumpSumUnit
}

export function onlyBlankRowsDiffer(before: DraftItem[], after: DraftItem[]): boolean {
  const [kept, next] = [before, after].map((items) => items.filter((item) => !isUnusedRow(item)))
  return kept.length === next.length && kept.every((item, index) => item === next[index])
}

export function duplicateItem(item: DraftItem): DraftItem {
  return { ...item, key: newKey(), selectionId: undefined, selectionPrice: undefined, outlet: undefined, cabinet: undefined, light: undefined, door: undefined, aircon: undefined, surface: undefined }
}

export function withKeysOf(typed: DraftItem[], saved: DraftItem[], keptBlank = ''): DraftItem[] {
  const ordered = clientOrder(typed).filter((item) => !isUntouchedBlank(item) || item.key === keptBlank)
  const filled = ordered.filter((item) => !isUntouchedBlank(item))
  if (filled.length !== saved.length || filled.some((item, index) => item.name.trim() !== saved[index].name)) {
    return saved
  }
  return ordered.map((item) => (isUntouchedBlank(item) ? item : { ...saved[filled.indexOf(item)], key: item.key }))
}

export function sectionOf(item: { trade: string }): string {
  return tradeKey(item.trade)
}

export function sectionsOf(items: { trade: string }[]): string[] {
  return [...new Set(items.map(sectionOf))]
}

export function clientOrder<T extends { trade: string }>(items: T[]): T[] {
  return sectionsOf(items).flatMap((section) => items.filter((item) => sectionOf(item) === section))
}

const siteOrder: string[][] = [
  ['保護'],
  ['拆除'],
  ['水電', '給排水', '配電'],
  ['泥作', '磁磚', '砌磚', '粉光'],
  ['防水'],
  ['木作', '天花板'],
  ['油漆', '塗裝', '批土'],
  ['系統櫃', '系統'],
  ['燈具', '電器', '家電', '燈'],
  ['清潔'],
]

const unknownTradeStage = siteOrder.length - 1.5

export function siteStage(trade: string): number {
  const name = canonicalTrade(trade)
  const stage = siteOrder.findIndex((keywords) => keywords.some((keyword) => name.includes(keyword)))
  return stage === -1 ? unknownTradeStage : stage
}

export function orderByTrade<T extends { trade: string }>(items: T[]): T[] {
  const trades = sectionsOf(items)
  const ordered = trades.map((trade, index) => ({ trade, index, stage: siteStage(trade) })).sort((a, b) => a.stage - b.stage || a.index - b.index)
  return ordered.flatMap(({ trade }) => items.filter((item) => tradeKey(item.trade) === trade))
}

function siteOrderIndex(items: DraftItem[], added: DraftItem): number {
  const trade = tradeKey(added.trade)
  const lastOfTrade = items.findLastIndex((item) => tradeKey(item.trade) === trade)
  if (lastOfTrade >= 0) {
    return lastOfTrade + 1
  }
  const sections = sectionsOf(items)
  const sameWork = sections.findLastIndex((section) => sameTrade(section, trade))
  const before = sameWork >= 0 ? sameWork : sections.findLastIndex((section) => siteStage(section) <= siteStage(trade))
  const next = sections[before + 1]
  return next === undefined ? items.length : items.findIndex((item) => tradeKey(item.trade) === next)
}

export function insertInSiteOrder(items: DraftItem[], added: DraftItem[]): DraftItem[] {
  return added.reduce(
    (placed, item) => placed.toSpliced(siteOrderIndex(placed, item), 0, item),
    items.filter((item) => !isUntouchedBlank(item)),
  )
}

export function followsSiteOrder(items: { trade: string }[]): boolean {
  const sections = sectionsOf(items)
  return sectionsOf(orderByTrade(items)).every((section, index) => section === sections[index])
}

export type DraftMargin = { revenue: number; cost: number; missingCost: number; missingTrades: string[]; unpriced: number }

export function draftMargin(drafts: DraftItem[], discount = 0): DraftMargin {
  let revenue = 0
  let cost = 0
  let unpriced = 0
  const missingTrades: string[] = []
  for (const draft of drafts) {
    if (isUnpriced(draft)) {
      unpriced += 1
      continue
    }
    const quantity = parseQuantity(draft.quantity) ?? 0
    const signed = draft.deduction ? -quantity : quantity
    const amount = lineAmount(signed, parseMoney(draft.unitPrice) ?? 0)
    revenue += amount
    const unitCost = draft.unitCost?.trim() ? parseMoney(draft.unitCost) : null
    if (unitCost === null || unitCost === 0) {
      if (amount > 0) {
        missingTrades.push(draft.trade)
      }
      continue
    }
    cost += lineAmount(signed, unitCost)
  }
  revenue -= discount
  return { revenue, cost, missingCost: missingTrades.length, missingTrades, unpriced }
}

export function isUnpriced(item: DraftItem): boolean {
  return !item.unitPrice.trim() && !isUntouchedBlank(item)
}

export function lacksQuantity(item: DraftItem): boolean {
  return !item.quantity.trim() && !isUntouchedBlank(item)
}

export type UnpricedEntry = { key: string; label: string }

function entriesOf(drafts: DraftItem[], unfilled: (item: DraftItem) => boolean): UnpricedEntry[] {
  return clientOrder(drafts).flatMap((item, index) => (unfilled(item) ? [{ key: item.key, label: `第 ${index + 1} 項${item.name.trim() ? `「${item.name.trim()}」` : ''}` }] : []))
}

export function unpricedItems(drafts: DraftItem[]): UnpricedEntry[] {
  return entriesOf(drafts, isUnpriced)
}

export function itemsWithoutQuantity(drafts: DraftItem[]): UnpricedEntry[] {
  return entriesOf(drafts, lacksQuantity)
}

export function unpricedMessage(entries: UnpricedEntry[]): string {
  if (entries.length === 0) {
    return ''
  }
  const shown = entries.slice(0, 5).map((entry) => entry.label)
  const more = entries.length > shown.length ? ` 等 ${entries.length} 項` : ''
  return `還有 ${entries.length} 項未填單價：${shown.join('、')}${more}。填好單價才能儲存或送出。`
}
