import type { CatalogItem, DoorInput } from '../api/types.ts'
import { normalizedName } from './catalogSuggestions.ts'
import { foldText } from './clientList.ts'
import { isRequestedDoor } from './doors.ts'
import type { ListCount, ListedForQuote, QuoteChange, QuoteList } from './listQuote.ts'
import { sameTrade } from './tradeKey.ts'
import { casePageApi } from '../api/casePage.ts'

const doorTrade = '木作'
const doorUnits = ['樘', '扇', '組', '式', '片']
const metalTradePattern = /鋁|窗|鐵|捲/
const otherWorkPattern = /拆|更換|維修|櫃|鎖|把手|門止|五金|油漆|鋁|窗|鐵|捲|大門|玄關/
const kindPatterns: Record<string, RegExp> = {
  房間門: /房間門|房門|臥室門/,
  浴室門: /浴室門|浴廁門|廁所門|塑鋼門/,
  推拉門: /推拉門|拉門|滑門/,
  隱藏門: /隱藏門|隱形門|暗門/,
  穀倉門: /穀倉門/,
  摺疊門: /[摺折]疊?門/,
}
const anyDoorPattern = /門片|門框|門扇|木門|室內門/

function hangsDoors(trade: string): boolean {
  return !trade.trim() || sameTrade(trade, doorTrade) || (trade.includes('門') && !metalTradePattern.test(trade))
}

export function countDoors(doors: DoorInput[]): ListCount[] {
  const groups = new Map<string, ListCount>()
  for (const { space, kind, quantity } of doors.filter((door) => !isRequestedDoor(door))) {
    const group = groups.get(foldText(kind)) ?? { kind, unit: '樘', count: 0, spaces: [] }
    const known = group.spaces.some((each) => each.space === space)
    const spaces = known ? group.spaces.map((each) => (each.space === space ? { ...each, count: each.count + quantity } : each)) : [...group.spaces, { space, count: quantity }]
    groups.set(foldText(kind), { ...group, count: group.count + quantity, spaces })
  }
  return [...groups.values()]
}

export function doorsForQuote(doors: DoorInput[]): ListedForQuote {
  const plain = doors.filter((door) => !isRequestedDoor(door) && !door.finish.trim())
  return { counts: countDoors(doors), note: plain.length > 0 ? `還沒定材質，單價會變：${plain.map(({ space, kind }) => `${space}${kind}`).join('、')}` : '' }
}

function detailText({ spaces }: ListCount): string {
  return spaces.map(({ space, count }) => `${space} ${count} 樘`).join('、')
}

function changeText({ kind, before, now, quoted, unit, detail, detailOnly }: QuoteChange): string {
  if (detailOnly) {
    return `${kind}：數量不變，現在是 ${detail}`
  }
  return `${kind}：原本 ${before} 樘（報價寫 ${quoted || '0'} ${unit}），${now === 0 ? '現在表上沒有了' : `現在 ${now} 樘`}`
}

function namesKind(name: string, kind: string): boolean {
  return kindPatterns[kind]?.test(name) ?? normalizedName(name).includes(foldText(kind))
}

export function doorCatalogOptions(kind: string, catalog: CatalogItem[]): CatalogItem[] {
  const rank = (item: CatalogItem) => (normalizedName(item.name) === foldText(kind) ? 0 : namesKind(item.name, kind) ? 2 : 4) + (item.unitPrice > 0 ? 0 : 1)
  return catalog
    .filter((item) => hangsDoors(item.trade) && doorUnits.includes(item.unit.trim()) && (namesKind(item.name, kind) || anyDoorPattern.test(item.name)) && !otherWorkPattern.test(item.name))
    .sort((a, b) => rank(a) - rank(b) || b.useCount - a.useCount)
}

export const doorQuote: QuoteList = {
  field: 'door',
  name: '室內門表',
  changeTitle: '室內門數量調整',
  sheetParam: 'doors',
  roundings: [{ label: '', round: String }],
  unitOf: () => '樘',
  tradeOf: () => doorTrade,
  sameWorkTrade: hangsDoors,
  options: ({ kind }, catalog) => doorCatalogOptions(kind, catalog),
  countText: ({ kind, count }) => `${kind} ${count} 樘`,
  spacesText: detailText,
  detailText,
  changeText,
  changeOrderLine: ({ kind, before, now }) => `${kind} ${before} 樘改成 ${now} 樘`,
  load: async (caseId) => {
    const { doors } = await casePageApi.listDoors(caseId)
    return { ...doorsForQuote(doors), rows: { doors } }
  },
}
