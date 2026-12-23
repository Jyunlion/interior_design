import { outletsApi } from '../api/client.ts'
import type { CatalogItem, OutletInput } from '../api/types.ts'
import { normalizedName } from './catalogSuggestions.ts'
import { foldText } from './clientList.ts'
import { parseQuantity } from './format.ts'
import type { ListCount, QuoteChange, QuoteList } from './listQuote.ts'
import { outletKinds, requestedKind } from './outlets.ts'
import { sameTrade } from './tradeKey.ts'

const outletTrade = '水電'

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

function outletUnit(kind: string): string {
  return kind.includes('迴路') ? '迴' : '處'
}

function kindOrder(kind: string): number {
  const index = outletKinds.findIndex((known) => foldText(known.kind) === foldText(kind))
  return index < 0 ? outletKinds.length : index
}

export function countOutlets(outlets: Pick<OutletInput, 'space' | 'kind' | 'quantity'>[]): ListCount[] {
  const counts = new Map<string, ListCount>()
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

export function countText({ kind, count, unit }: Pick<ListCount, 'kind' | 'count' | 'unit'>): string {
  return `${kind} ${count} ${unit}`
}

export function spacesText({ spaces }: ListCount): string {
  return spaces.map(({ space, count }) => `${space} ${count}`).join('、')
}

function detailText({ spaces, unit }: ListCount): string {
  return spaces.map(({ space, count }) => `${space} ${count} ${unit}`).join('、')
}

export function changeText({ kind, unit, before, now, quoted, detail, detailOnly }: QuoteChange): string {
  if (detailOnly) {
    return `${kind}：數量不變，現在是 ${detail}`
  }
  const edited = parseQuantity(quoted) === before * 1000 ? '' : `（報價寫 ${quoted || '0'} ${unit}）`
  return `${kind}：原本 ${before} ${unit}${edited}，${now === 0 ? '現在表上沒有了' : `現在 ${now} ${unit}`}`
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

export const outletQuote: QuoteList = {
  field: 'outlet',
  name: '開關插座表',
  changeTitle: '開關插座數量調整',
  sheetParam: 'outlets',
  roundings: [{ label: '', round: (count) => String(count) }],
  unitOf: outletUnit,
  tradeOf: () => outletTrade,
  sameWorkTrade: (trade) => electrical(trade),
  options: ({ kind }, catalog) => catalogOptions(kind, catalog),
  countText,
  spacesText,
  detailText,
  changeText,
  changeOrderLine: ({ kind, unit, before, now }) => `${kind} ${before} ${unit}改成 ${now} ${unit}`,
  load: async (caseId) => ({ counts: countOutlets((await outletsApi.list(caseId)).outlets), note: '' }),
}
