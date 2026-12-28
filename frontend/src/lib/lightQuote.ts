import type { CatalogItem, LightInput } from '../api/types.ts'
import { normalizedName } from './catalogSuggestions.ts'
import { foldText } from './clientList.ts'
import { formatQuantity } from './format.ts'
import { isRequestedLight, isStripKind, isStripLight } from './lights.ts'
import type { ListCount, ListedForQuote, QuoteChange, QuoteList } from './listQuote.ts'
import { sameTrade } from './tradeKey.ts'
import { casePageApi } from '../api/casePage.ts'

const lightTrade = '燈具'
const wiringTrade = '水電'
const lampUnits = ['盞', '組', '個', '支', '顆', '只', '座', '處']
const lengthUnits = ['公尺', '米', 'm', 'M']
const otherWorkPattern = /迴路|出線|配線|拆|更換|維修|燈溝/
const wattsPattern = / \d+W$/
const kindPatterns: Record<string, RegExp> = {
  嵌燈: /[嵌崁]燈/,
  燈條: /燈條|燈帶/,
  軌道燈: /軌道/,
  吊燈: /吊燈/,
  吸頂燈: /吸頂/,
  壁燈: /壁燈/,
}

function isLength(kind: string): boolean {
  return isStripKind(kind)
}

function groupOf(light: LightInput): string {
  return isStripLight(light) || light.watts === null ? light.kind : `${light.kind} ${light.watts}W`
}

function kindOf(group: string): string {
  return group.replace(wattsPattern, '')
}

function metresRoundedUp(cm: number): string {
  return formatQuantity(Math.ceil(cm / 10) * 100)
}

function amount(kind: string, count: number): string {
  return isLength(kind) ? `${count} cm` : `${count} 盞`
}

function quoted(kind: string, count: number): string {
  return isLength(kind) ? `${metresRoundedUp(count)} 公尺` : `${count} 盞`
}

export function countLights(lights: LightInput[]): ListCount[] {
  const groups = new Map<string, ListCount>()
  for (const light of lights.filter((each) => !isRequestedLight(each))) {
    const strip = isStripLight(light)
    const size = strip ? (light.lengthCm ?? 0) : light.quantity
    if (size === 0) {
      continue
    }
    const kind = groupOf(light)
    const group = groups.get(foldText(kind)) ?? { kind, unit: strip ? '公尺' : '盞', count: 0, spaces: [] }
    const known = group.spaces.some(({ space }) => space === light.space)
    const spaces = known ? group.spaces.map((each) => (each.space === light.space ? { ...each, count: each.count + size } : each)) : [...group.spaces, { space: light.space, count: size }]
    groups.set(foldText(kind), { ...group, count: group.count + size, spaces })
  }
  return [...groups.values()]
}

export function lightsForQuote(lights: LightInput[]): ListedForQuote {
  const unmeasured = lights.filter((light) => isStripKind(light.kind) && light.lengthCm === null)
  return { counts: countLights(lights), note: unmeasured.length > 0 ? `還沒填長度，沒算進去：${unmeasured.map(({ space, purpose, kind }) => `${space}${purpose || kind}`).join('、')}` : '' }
}

function detailText({ kind, spaces }: ListCount): string {
  return spaces.map(({ space, count }) => `${space} ${amount(kind, count)}`).join('、')
}

function changeText({ kind, before, now, quoted: written, unit, detail, detailOnly }: QuoteChange): string {
  if (detailOnly) {
    return `${kind}：數量不變，現在是 ${detail}`
  }
  return `${kind}：原本 ${amount(kind, before)}（報價寫 ${written || '0'} ${unit}），${now === 0 ? '現在表上沒有了' : `現在 ${amount(kind, now)}`}`
}

function matchesKind({ name }: Pick<CatalogItem, 'name'>, group: string): boolean {
  const kind = kindOf(group)
  return kindPatterns[kind]?.test(name) ?? normalizedName(name).includes(foldText(kind))
}

export function lightCatalogOptions(group: string, catalog: CatalogItem[]): CatalogItem[] {
  const units = isLength(group) ? lengthUnits : lampUnits
  const watts = wattsPattern.exec(group)?.[0].trim().toLowerCase() ?? ''
  const rank = (item: CatalogItem) => (normalizedName(item.name) === foldText(group) ? 0 : watts && normalizedName(item.name).includes(watts) ? 2 : 4) + (item.unitPrice > 0 ? 0 : 1)
  return catalog
    .filter((item) => (sameTrade(item.trade, lightTrade) || sameTrade(item.trade, wiringTrade) || !item.trade.trim()) && units.includes(item.unit.trim()) && matchesKind(item, group) && !otherWorkPattern.test(item.name))
    .sort((a, b) => rank(a) - rank(b) || b.useCount - a.useCount)
}

export const lightQuote: QuoteList = {
  field: 'light',
  name: '燈具表',
  changeTitle: '燈具數量調整',
  sheetParam: 'lights',
  roundings: [{ label: '', round: (count, kind = '') => (isLength(kind) ? metresRoundedUp(count) : String(count)) }],
  unitOf: (kind) => (isLength(kind) ? '公尺' : '盞'),
  tradeOf: () => lightTrade,
  sameWorkTrade: (trade) => !trade.trim() || sameTrade(trade, lightTrade) || sameTrade(trade, wiringTrade),
  options: ({ kind }, catalog) => lightCatalogOptions(kind, catalog),
  countText: ({ kind, count }) => `${kind} ${quoted(kind, count)}`,
  spacesText: detailText,
  detailText,
  changeText,
  changeOrderLine: ({ kind, before, now }) => `${kind} ${quoted(kind, before)}改成 ${quoted(kind, now)}`,
  load: async (caseId) => {
    const { lights } = await casePageApi.listLights(caseId)
    return { ...lightsForQuote(lights), rows: { lights } }
  },
}
