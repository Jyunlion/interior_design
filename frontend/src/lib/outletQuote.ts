import type { CatalogItem, OutletInput } from '../api/types.ts'
import { normalizedName } from './catalogSuggestions.ts'
import { foldText } from './clientList.ts'
import type { ChangeOrderDraft } from './drafts.ts'
import { formatQuantity, lineAmount, parseMoney, parseQuantity } from './format.ts'
import { appendReplacingBlanks, blankItem, fromCatalog, type DraftItem } from './items.ts'
import { outletKinds, requestedKind } from './outlets.ts'
import { sameTrade } from './tradeKey.ts'

const outletTrade = '水電'

export type OutletCount = { kind: string; unit: string; count: number; spaces: { space: string; count: number }[] }

export type OutletChange = { key: string; kind: string; unit: string; before: number; now: number; quoted: string }

export type OutletSetting = { picked?: boolean; quantity?: string; price?: string; optionId?: number; reuse?: boolean }

export type OutletPlan = {
  count: OutletCount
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

export const withoutCatalog = 0

const countedUnits = ['處', '迴', '組', '個', '只', '座', '口', '點', '孔', '顆', '盞', '迴路']
const otherWorkPattern = /移位|遷移|拆|更換|維修/
const usbPattern = /usb/i
const kindPatterns: Record<string, RegExp> = {
  雙插: /雙孔?插|雙聯插/,
  單插: /單孔?插/,
  專用迴路: /專用?迴路|專迴/,
  usb插座: usbPattern,
  網路: /網路/,
  電視: /電視/,
  單切開關: /單切/,
  雙切開關: /雙切|三路/,
  燈具出線: /燈.*出線|出線口/,
}

export function outletUnit(kind: string): string {
  return kind.includes('迴路') ? '迴' : '處'
}

function kindOrder(kind: string): number {
  const index = outletKinds.findIndex((known) => foldText(known.kind) === foldText(kind))
  return index < 0 ? outletKinds.length : index
}

export function countOutlets(outlets: Pick<OutletInput, 'space' | 'kind' | 'quantity'>[]): OutletCount[] {
  const counts = new Map<string, OutletCount>()
  for (const { space, kind, quantity } of outlets) {
    if (kind === requestedKind) {
      continue
    }
    const counted = counts.get(foldText(kind)) ?? { kind, unit: outletUnit(kind), count: 0, spaces: [] }
    const known = counted.spaces.find((entry) => entry.space === space)
    const spaces = known ? counted.spaces.map((entry) => (entry === known ? { space, count: entry.count + quantity } : entry)) : [...counted.spaces, { space, count: quantity }]
    counts.set(foldText(kind), { ...counted, count: counted.count + quantity, spaces })
  }
  return [...counts.values()].sort((a, b) => kindOrder(a.kind) - kindOrder(b.kind))
}

export function countText({ kind, count, unit }: Pick<OutletCount, 'kind' | 'count' | 'unit'>): string {
  return `${kind} ${count} ${unit}`
}

export function spacesText({ spaces }: OutletCount): string {
  return spaces.map(({ space, count }) => `${space} ${count}`).join('、')
}

function comesFrom(item: DraftItem, kind: string): boolean {
  return item.outlet !== undefined && foldText(item.outlet.kind) === foldText(kind)
}

export function outletChanges(items: DraftItem[], counts: OutletCount[]): OutletChange[] {
  return items.flatMap((item) => {
    if (!item.outlet) {
      return []
    }
    const { kind, count: before } = item.outlet
    const now = counts.find((counted) => foldText(counted.kind) === foldText(kind))?.count ?? 0
    const settled = before === now || parseQuantity(item.quantity) === now * 1000
    return settled ? [] : [{ key: item.key, kind, unit: item.unit.trim() || outletUnit(kind), before, now, quoted: item.quantity.trim() }]
  })
}

export function changeText({ kind, unit, before, now, quoted }: OutletChange): string {
  const edited = parseQuantity(quoted) === before * 1000 ? '' : `（報價寫 ${quoted || '0'} ${unit}）`
  return `${kind}：原本 ${before} ${unit}${edited}，${now === 0 ? '現在表上沒有了' : `現在 ${now} ${unit}`}`
}

export function applyOutletChanges(items: DraftItem[], changes: OutletChange[]): DraftItem[] {
  return items.flatMap((item) => {
    const change = changes.find(({ key }) => key === item.key)
    if (!change) {
      return [item]
    }
    return change.now === 0 ? [] : [{ ...item, quantity: String(change.now), outlet: { kind: change.kind, count: change.now } }]
  })
}

export function keepQuotedQuantities(items: DraftItem[], changes: OutletChange[]): DraftItem[] {
  return items.map((item) => {
    const change = changes.find(({ key }) => key === item.key)
    return change ? { ...item, outlet: { kind: change.kind, count: change.now } } : item
  })
}

export function missingOutlets(items: DraftItem[], counts: OutletCount[]): OutletCount[] {
  return counts.filter(({ kind }) => !items.some((item) => comesFrom(item, kind)))
}

export function hasOutletLines(items: DraftItem[]): boolean {
  return items.some((item) => item.outlet !== undefined)
}

function electrical(trade: string): boolean {
  return !trade.trim() || sameTrade(trade, outletTrade) || trade.includes('弱電')
}

function named(item: { name: string }, kind: string): boolean {
  return normalizedName(item.name) === foldText(kind)
}

function matchesKind(name: string, kind: string): boolean {
  const pattern = kindPatterns[foldText(kind)]
  return pattern ? pattern.test(name) && (pattern === usbPattern || !usbPattern.test(name)) : normalizedName(name).includes(foldText(kind))
}

export function catalogOptions(kind: string, catalog: CatalogItem[]): CatalogItem[] {
  const rank = (item: CatalogItem) => (named(item, kind) ? 0 : 2) + (item.unitPrice > 0 ? 0 : 1)
  return catalog
    .filter((item) => electrical(item.trade) && countedUnits.includes(item.unit.trim()) && (named(item, kind) || (matchesKind(item.name, kind) && !otherWorkPattern.test(item.name))))
    .sort((a, b) => rank(a) - rank(b) || b.useCount - a.useCount)
}

function sameWork(item: DraftItem, name: string): boolean {
  return !item.deduction && !item.outlet && electrical(item.trade) && normalizedName(item.name) === normalizedName(name)
}

export function planOutlet(count: OutletCount, setting: OutletSetting, catalog: CatalogItem[], items: DraftItem[]): OutletPlan {
  const options = catalogOptions(count.kind, catalog)
  const option = setting.optionId === undefined ? (options[0] ?? null) : (options.find(({ id }) => id === setting.optionId) ?? null)
  const linked = items.find((item) => comesFrom(item, count.kind))
  const existing = linked ? [] : items.filter((item) => sameWork(item, count.kind) || (option && sameWork(item, option.name)))
  const unit = option?.unit ?? count.unit
  const reusable = existing.length === 1 && existing[0].unit.trim() === unit.trim() ? existing[0] : null
  const reuse = linked !== undefined || (reusable !== null && (setting.reuse ?? true))
  const target = linked ?? reusable
  const quantity = setting.quantity ?? String(count.count)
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

export function planUnit({ option, count, reuse, target }: OutletPlan): string {
  return reuse && target ? target.unit : (option?.unit ?? count.unit)
}

export function planProblem({ count, quantity, price, reuse }: OutletPlan): string {
  const parsed = parseQuantity(quantity)
  if (parsed === null || parsed <= 0) {
    return `「${count.kind}」數量要大於 0`
  }
  const amount = price.trim() ? parseMoney(price) : 0
  return !reuse && (amount === null || amount < 0) ? `「${count.kind}」單價要是整數元，還不知道可以留空` : ''
}

function plannedLine({ count, option, quantity, price }: OutletPlan): DraftItem {
  const base = option ? fromCatalog(option) : { ...blankItem(outletTrade), name: count.kind, unit: count.unit }
  return { ...base, trade: base.trade.trim() || outletTrade, quantity: formatQuantity(parseQuantity(quantity) ?? 0), unitPrice: price.trim(), outlet: { kind: count.kind, count: count.count } }
}

export function applyOutletPlans(items: DraftItem[], plans: OutletPlan[]): DraftItem[] {
  const updates = new Map(plans.flatMap((plan) => (plan.reuse && plan.target ? [[plan.target.key, plan] as const] : [])))
  const updated = items.map((item) => {
    const plan = updates.get(item.key)
    return plan ? { ...item, quantity: formatQuantity(parseQuantity(plan.quantity) ?? 0), outlet: { kind: plan.count.kind, count: plan.count.count } } : item
  })
  return appendReplacingBlanks(
    updated,
    plans.filter((plan) => !plan.reuse).map(plannedLine),
  )
}

export function planSummary(plans: OutletPlan[]): string {
  const updated = plans.filter((plan) => plan.reuse).length
  const added = plans.length - updated
  return [added > 0 ? `加入 ${added} 項` : '', updated > 0 ? `更新 ${updated} 項` : ''].filter(Boolean).join('、')
}

export function outletChangeOrder(changes: OutletChange[], missing: OutletCount[]): ChangeOrderDraft {
  const lines = [...changes.map(({ kind, unit, before, now }) => `${kind} ${before} ${unit}改成 ${now} ${unit}`), ...missing.map((count) => `加 ${countText(count)}`)]
  return { title: '開關插座數量調整', reason: `開關插座表有調整：${lines.join('、')}` }
}
