import type { CabinetInput, CatalogItem } from '../api/types.ts'
import { cabinetForms, cabinetKinds, isRequested } from './cabinets.ts'
import { normalizedName } from './catalogSuggestions.ts'
import { foldText } from './clientList.ts'
import { formatQuantity } from './format.ts'
import type { ListCount, ListedForQuote, QuoteChange, QuoteList } from './listQuote.ts'
import { sameTrade } from './tradeKey.ts'
import { casePageApi } from '../api/casePage.ts'

export const cmPerFoot = 30.3

const footUnits = ['尺', '台尺']
const otherWorkPattern = /噴漆|油漆|拆|更換|維修|門片/
const formPatterns: [string, RegExp][] = [
  ['半高櫃', /半高|中高/],
  ['吊櫃', /吊櫃|上櫃/],
  ['矮櫃', /矮|下櫃|電視|地櫃|浴櫃/],
  ['高櫃', /高櫃|衣櫃|書櫃|鞋櫃|到頂/],
]

function feetRoundedUp(cm: number, step: number): string {
  const steps = Math.ceil(Number((cm / cmPerFoot / step).toFixed(6)))
  return formatQuantity(Math.round(steps * step * 1000))
}

export function tradeOfGroup(group: string): string {
  return cabinetKinds.find((kind) => group.startsWith(kind)) ?? '系統櫃'
}

function groupOrder(group: string): number {
  const kind = cabinetKinds.findIndex((known) => group.startsWith(known))
  return kind * cabinetForms.length + cabinetForms.findIndex((form) => group.endsWith(` ${form}`))
}

export function measureCabinets(cabinets: CabinetInput[]): ListCount[] {
  const groups = new Map<string, ListCount>()
  for (const { space, name, kind, form, widthCm } of cabinets.filter((cabinet) => !isRequested(cabinet))) {
    if (widthCm === null) {
      continue
    }
    const group = `${kind} ${form}`
    const measured = groups.get(group) ?? { kind: group, unit: '尺', count: 0, spaces: [] }
    groups.set(group, { ...measured, count: measured.count + widthCm, spaces: [...measured.spaces, { space: `${space}${name}`, room: space, count: widthCm }] })
  }
  return [...groups.values()].sort((a, b) => groupOrder(a.kind) - groupOrder(b.kind))
}

export function unmeasuredNote(cabinets: CabinetInput[]): string {
  const unmeasured = cabinets.filter((cabinet) => !isRequested(cabinet) && cabinet.widthCm === null)
  return unmeasured.length > 0 ? `還沒填寬度，沒算進去：${unmeasured.map(({ space, name }) => `${space}${name}`).join('、')}` : ''
}

export function measuredForQuote(cabinets: CabinetInput[]): ListedForQuote {
  return { counts: measureCabinets(cabinets), note: unmeasuredNote(cabinets) }
}

function changeText({ kind, before, now, quoted, unit, next, detail, detailOnly }: QuoteChange): string {
  if (detailOnly) {
    return `${kind}：尺數不變，現在是 ${detail}`
  }
  return `${kind}：原本寬 ${before} cm（報價寫 ${quoted || '0'} ${unit}），${now === 0 ? '現在表上沒有了' : `現在 ${now} cm（${next} ${unit}）`}`
}

function offered(name: string, group: string): boolean {
  const [form] = formPatterns.find(([, pattern]) => pattern.test(name)) ?? ['']
  return !form || group.endsWith(` ${form}`)
}

function matchesForm(name: string, group: string): boolean {
  return formPatterns.some(([form, pattern]) => group.endsWith(` ${form}`) && pattern.test(name) && offered(name, group))
}

export function cabinetCatalogOptions(group: string, catalog: CatalogItem[]): CatalogItem[] {
  const trade = tradeOfGroup(group)
  const named = (item: CatalogItem) => normalizedName(item.name) === foldText(group)
  const rank = (item: CatalogItem) => (named(item) ? 0 : matchesForm(item.name, group) ? 2 : 4) + (item.unitPrice > 0 ? 0 : 1)
  return catalog
    .filter((item) => footUnits.includes(item.unit.trim()) && (sameTrade(item.trade, trade) || item.name.includes(trade)) && !otherWorkPattern.test(item.name) && (named(item) || offered(item.name, group)))
    .sort((a, b) => rank(a) - rank(b) || b.useCount - a.useCount)
}

export const cabinetQuote: QuoteList = {
  field: 'cabinet',
  name: '櫃體表',
  changeTitle: '櫃體尺寸調整',
  sheetParam: 'cabinets',
  roundings: [
    { label: '進位到整尺', round: (cm) => feetRoundedUp(cm, 1) },
    { label: '進位到半尺', round: (cm) => feetRoundedUp(cm, 0.5) },
    { label: '進位到 0.1 尺', round: (cm) => feetRoundedUp(cm, 0.1) },
  ],
  roundingHint: `同做法、同櫃型的寬度加總後換算，1 尺 = ${cmPerFoot} cm。`,
  unitOf: () => '尺',
  tradeOf: ({ kind }) => tradeOfGroup(kind),
  sameWorkTrade: (trade, { kind }) => !trade.trim() || sameTrade(trade, tradeOfGroup(kind)),
  options: ({ kind }, catalog) => cabinetCatalogOptions(kind, catalog),
  countText: ({ kind, count }) => `${kind} ${feetRoundedUp(count, 1)} 尺`,
  spacesText: ({ spaces, count }) => `${spaces.map((cabinet) => `${cabinet.space} ${cabinet.count}`).join('、')}${spaces.length > 1 ? `，共 ${count}` : ''} cm`,
  detailText: ({ spaces }) => spaces.map(({ space, count }) => `${space} 寬 ${count} cm`).join('、'),
  changeText,
  changeOrderLine: ({ kind, before, now, quoted, next, unit }) => `${kind} 寬 ${before} cm（${quoted} ${unit}）改成 ${now} cm（${next} ${unit}）`,
  load: async (caseId) => {
    const { cabinets } = await casePageApi.listCabinets(caseId)
    return { ...measuredForQuote(cabinets), rows: { cabinets } }
  },
}
