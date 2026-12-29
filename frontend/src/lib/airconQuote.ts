import type { AirconInput, CatalogItem } from '../api/types.ts'
import { isRequestedAircon, kilowatts } from './airconUnits.ts'
import { normalizedName } from './catalogSuggestions.ts'
import { foldText } from './clientList.ts'
import type { ListCount, ListedForQuote, QuoteChange, QuoteList } from './listQuote.ts'
import { casePageApi } from '../api/casePage.ts'

const airconTrade = '空調'
const airconUnits = ['台', '組', '式', '套', '對']
const tradePattern = /空調|冷氣/
const airconPattern = /冷氣|空調|分離式|壁掛|吊隱|[嵌崁]入|落地|窗型/
const otherWorkPattern = /拆|移機|清洗|保養|維修|配管|銅管|冷媒|排水|洩水|迴路|電源|配電|支架|風管|出風口|包管|遮/

function groupName({ kind, coolingW }: Pick<AirconInput, 'kind' | 'coolingW'>): string {
  return coolingW === null ? kind : `${kind} ${kilowatts(coolingW)}`
}

function installs(trade: string): boolean {
  return !trade.trim() || tradePattern.test(trade)
}

export function countAircons(aircons: AirconInput[]): ListCount[] {
  const groups = new Map<string, ListCount>()
  for (const aircon of aircons.filter((each) => !isRequestedAircon(each))) {
    const { space, quantity } = aircon
    const kind = groupName(aircon)
    const group = groups.get(foldText(kind)) ?? { kind, unit: '台', count: 0, spaces: [] }
    const known = group.spaces.some((each) => each.space === space)
    const spaces = known ? group.spaces.map((each) => (each.space === space ? { ...each, count: each.count + quantity } : each)) : [...group.spaces, { space, count: quantity }]
    groups.set(foldText(kind), { ...group, count: group.count + quantity, spaces })
  }
  return [...groups.values()]
}

export function airconsForQuote(aircons: AirconInput[]): ListedForQuote {
  const unsized = aircons.filter((aircon) => !isRequestedAircon(aircon) && aircon.coolingW === null)
  return { counts: countAircons(aircons), note: unsized.length > 0 ? `還沒定大小，單價會變：${unsized.map(({ space, kind }) => `${space}${kind}`).join('、')}` : '' }
}

function detailText({ spaces }: ListCount): string {
  return spaces.map(({ space, count }) => `${space} ${count} 台`).join('、')
}

function changeText({ kind, before, now, quoted, unit, detail, detailOnly }: QuoteChange): string {
  if (detailOnly) {
    return `${kind}：數量不變，現在是 ${detail}`
  }
  return `${kind}：原本 ${before} 台（報價寫 ${quoted || '0'} ${unit}），${now === 0 ? '現在表上沒有了' : `現在 ${now} 台`}`
}

export function airconCatalogOptions(group: string, catalog: CatalogItem[]): CatalogItem[] {
  const [kind, size = ''] = group.split(' ')
  const rank = ({ name, unitPrice }: CatalogItem) => (normalizedName(name).includes(foldText(kind)) ? 0 : 4) + (size && name.includes(size) ? 0 : 2) + (unitPrice > 0 ? 0 : 1)
  return catalog
    .filter((item) => installs(item.trade) && airconUnits.includes(item.unit.trim()) && airconPattern.test(item.name) && !otherWorkPattern.test(item.name))
    .sort((a, b) => rank(a) - rank(b) || b.useCount - a.useCount)
}

export const airconQuote: QuoteList = {
  field: 'aircon',
  name: '冷氣配置表',
  changeTitle: '冷氣數量調整',
  sheetParam: 'aircons',
  roundings: [{ label: '', round: String }],
  unitOf: () => '台',
  tradeOf: () => airconTrade,
  sameWorkTrade: installs,
  options: ({ kind }, catalog) => airconCatalogOptions(kind, catalog),
  countText: ({ kind, count }) => `${kind} ${count} 台`,
  spacesText: detailText,
  detailText,
  changeText,
  changeOrderLine: ({ kind, before, now }) => `${kind} ${before} 台改成 ${now} 台`,
  load: async (caseId) => {
    const { aircons } = await casePageApi.listAircons(caseId)
    return { ...airconsForQuote(aircons), rows: { aircons } }
  },
}
