import type { CatalogItem, SurfaceKey, SurfaceSchedule } from '../api/types.ts'
import { normalizedName } from './catalogSuggestions.ts'
import { foldText } from './clientList.ts'
import { formatQuantity } from './format.ts'
import type { ListCount, ListedForQuote, QuoteChange, QuoteList } from './listQuote.ts'
import { catalogWork, type MeasureBasis } from './measuredLines.ts'
import { unitKind } from './measurements.ts'
import { guessTrade } from './selectionTrades.ts'
import { type FinishView, quoteTenths, quoteText, quoteUnit, scheduleRooms, surfaceKeys, surfaceLabels, type SurfaceView, undeductedText } from './surfaces.ts'
import { sameTrade } from './tradeKey.ts'
import { casePageApi } from '../api/casePage.ts'

const maxTitle = 100
const maxNamed = 6
const otherWorkPattern = /拆|打除|保護|清潔|細清|粗清|防水|隔間|整平/
const usualTrades: Partial<Record<SurfaceKey, string>> = { wall: '油漆', ceiling: '油漆', skirting: '木作' }
const wantedBases: Record<SurfaceKey, MeasureBasis[]> = { floor: ['floor', 'floorWall'], wall: ['wall', 'floorWall'], ceiling: ['ceiling'], skirting: ['perimeter'] }

export function surfaceOfKind(kind = ''): SurfaceKey {
  return surfaceKeys.find((surface) => kind.endsWith(`（${surfaceLabels[surface]}）`)) ?? 'floor'
}

function kindOf({ title }: FinishView, surface: SurfaceKey): string {
  return `${[...title].slice(0, maxTitle).join('')}（${surfaceLabels[surface]}）`
}

function tradeOf({ choice, title }: FinishView, surface: SurfaceKey): string {
  return choice?.trade.trim() || guessTrade(title, []) || usualTrades[surface] || ''
}

type Placed = { surface: SurfaceView; view: FinishView }

function placeName({ surface: { space, surface }, view: { part } }: Placed): string {
  return `${space}${surfaceLabels[surface]}${part ? `（${part}）` : ''}`
}

function leftOut(reason: string, placed: Placed[]): string {
  const names = placed.slice(0, maxNamed).map(placeName).join('、')
  return placed.length > 0 ? `${reason}，沒算進去：${names}${placed.length > maxNamed ? ` 等 ${placed.length} 面` : ''}。` : ''
}

export function surfacesForQuote(schedule: SurfaceSchedule): ListedForQuote {
  const placed = scheduleRooms(schedule).flatMap(({ surfaces }) => surfaces.flatMap((surface) => [surface.main, ...surface.parts].map((view): Placed => ({ surface, view }))))
  const chosen = placed.filter(({ view }) => view.title !== '')
  const groups = new Map<string, ListCount>()
  for (const { surface, view } of chosen) {
    if (!view.amount) {
      continue
    }
    const kind = kindOf(view, surface.surface)
    const group = groups.get(foldText(kind)) ?? { kind, unit: quoteUnit(surface.surface), count: 0, spaces: [], trade: tradeOf(view, surface.surface) }
    const space = `${surface.space}${view.part ? view.part : ''}`
    groups.set(foldText(kind), { ...group, count: group.count + view.amount, spaces: [...group.spaces, { space, room: surface.space, count: view.amount, wastePercent: view.finish?.wastePercent ?? 0 }] })
  }
  const bySurface = (count: ListCount) => surfaceKeys.indexOf(surfaceOfKind(count.kind))
  const undeducted = schedule.rooms.flatMap((room) => {
    const counted = chosen.find(({ surface, view }) => surface.space === room.name && view.amount && undeductedText([room], surface.surface))
    return counted ? [`${room.name}的${undeductedText([room], counted.surface.surface)}。`] : []
  })
  const notes = [...undeducted, leftOut('還沒量', chosen.filter(({ view }) => view.amount === null)), leftOut('還沒選材料', placed.filter(({ view }) => view.state === 'unchosen'))]
  return { counts: [...groups.values()].sort((a, b) => bySurface(a) - bySurface(b)), note: notes.filter(Boolean).join('') }
}

function detailText({ kind, spaces }: ListCount): string {
  return spaces.map(({ space, count, wastePercent }) => `${space} ${quoteText(count, surfaceOfKind(kind))}${wastePercent ? `（含損耗 ${wastePercent}%）` : ''}`).join('、')
}

function spacesText(count: ListCount): string {
  const surface = surfaceOfKind(count.kind)
  const eachRounded = count.spaces.reduce((sum, space) => sum + quoteTenths(space.count, surface), 0)
  return `${detailText(count)}${eachRounded === quoteTenths(count.count, surface) ? '' : `，先加總再取位是 ${quoteText(count.count, surface)}`}`
}

function detailFits(detail: string, { kind, count }: Pick<ListCount, 'kind' | 'count'>): boolean {
  const listed = [...detail.matchAll(/ (\d+)\.(\d) (?:坪|尺)(?=、|（|$)/g)].map(([, whole, tenth]) => Number(whole) * 10 + Number(tenth))
  return Math.abs(listed.reduce((sum, part) => sum + part, 0) - quoteTenths(count, surfaceOfKind(kind))) <= Math.floor((listed.length + 1) / 2)
}

function changeText({ kind, before, now, quoted, unit, detail, detailOnly }: QuoteChange): string {
  const surface = surfaceOfKind(kind)
  if (detailOnly) {
    return `${kind}：數量不變，現在是 ${detail}`
  }
  return `${kind}：原本 ${quoteText(before, surface)}（報價寫 ${quoted || '0'} ${unit}），${now === 0 ? '現在表上沒有了' : `現在 ${quoteText(now, surface)}`}`
}

export function surfaceCatalogOptions({ kind, trade = '' }: ListCount, catalog: CatalogItem[]): CatalogItem[] {
  const surface = surfaceOfKind(kind)
  const title = normalizedName(kind.slice(0, kind.lastIndexOf('（')))
  const named = (item: CatalogItem) => title.includes(normalizedName(item.name)) || normalizedName(item.name).includes(title)
  const rank = (item: CatalogItem) => (named(item) ? 0 : 2) + (item.unitPrice > 0 ? 0 : 1)
  return catalog
    .filter((item) => {
      const basis = catalogWork(item)?.basis
      const fits = basis ? wantedBases[surface].includes(basis) : named(item)
      return unitKind(item.unit) === (surface === 'skirting' ? 'perimeter' : 'ping') && fits && sameTrade(item.trade, trade) && !otherWorkPattern.test(item.name)
    })
    .sort((a, b) => rank(a) - rank(b) || b.useCount - a.useCount)
}

export const surfaceQuote: QuoteList = {
  field: 'surface',
  name: '面材表',
  changeTitle: '面材數量調整',
  sheetParam: 'surfaces',
  roundings: [
    { label: '取到小數一位', round: (raw, kind) => formatQuantity(quoteTenths(raw, surfaceOfKind(kind)) * 100) },
    { label: '進位到整數', round: (raw, kind) => formatQuantity(Math.ceil(quoteTenths(raw, surfaceOfKind(kind)) / 10) * 1000) },
  ],
  roundingHint: '同一種材料、同一種面的面積加總後換算，已經含表上寫的損耗。1 坪 = 3.3058 m²，踢腳 1 尺 = 30.3 cm。',
  unitOf: (kind) => quoteUnit(surfaceOfKind(kind)),
  tradeOf: ({ trade = '' }) => trade,
  sameWorkTrade: (trade, count) => !trade.trim() || !count.trade || sameTrade(trade, count.trade),
  options: surfaceCatalogOptions,
  detailFits,
  countText: ({ kind, count }) => `${kind} ${quoteText(count, surfaceOfKind(kind))}`,
  spacesText,
  detailText,
  changeText,
  changeOrderLine: ({ kind, quoted, unit, next }) => `${kind} ${quoted} ${unit}改成 ${next} ${unit}`,
  load: async (caseId) => {
    const surfaces = await casePageApi.getSurfaces(caseId)
    return { ...surfacesForQuote(surfaces), rows: { surfaces } }
  },
}
