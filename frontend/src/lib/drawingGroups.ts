import type { CaseDocument } from '../api/types.ts'
import type { DocumentGroup } from './documents.ts'

export type SheetKind = 'plan' | 'elevation' | 'electric' | 'render' | 'other'

export type SheetGroup = { kind: SheetKind; label: string; sheets: DocumentGroup[] }

const labels: [SheetKind, string][] = [
  ['plan', '平面'],
  ['elevation', '立面'],
  ['electric', '水電燈具'],
  ['render', '3D 圖'],
  ['other', '其他圖面'],
]

const words: [SheetKind, RegExp][] = [
  ['render', /3d|透視|模擬|渲染|效果圖|示意圖/i],
  ['elevation', /立面|剖面|展開|大樣|詳圖|櫃/],
  ['electric', /水電|插座|開關|燈|照明|迴路|弱電|配電|電氣|配管|給水|排水|管線|空調|冷氣/],
  ['plan', /平面|配置|隔間|拆除|天花|地坪|地磚|地板|鋪面|現況|放樣|丈量|尺寸|動線/],
]

const tradeWords: [SheetKind, RegExp][] = [
  ['electric', /水電|弱電|空調|冷氣|燈/],
  ['elevation', /木作|系統櫃|廚具/],
]

const manySheets = 8

const kindIn = (known: [SheetKind, RegExp][], text: string) => known.find(([, pattern]) => pattern.test(text))?.[0]

export function sheetKind({ title, trades = [] }: Pick<CaseDocument, 'title' | 'trades'>): SheetKind {
  return kindIn(words, title) ?? kindIn(tradeWords, trades.join(' ')) ?? 'other'
}

const byTitle = (a: DocumentGroup, b: DocumentGroup) => a.latest.title.localeCompare(b.latest.title, 'zh-Hant', { numeric: true }) || a.latest.groupId - b.latest.groupId

export function sheetGroups(groups: DocumentGroup[]): SheetGroup[] {
  const drawings = groups.filter(({ latest }) => latest.category === 'drawing')
  return labels
    .map(([kind, label]) => ({ kind, label, sheets: drawings.filter(({ latest }) => sheetKind(latest) === kind).sort(byTitle) }))
    .filter(({ sheets }) => sheets.length > 0)
}

export const sheetsInOrder = (groups: DocumentGroup[]) => sheetGroups(groups).flatMap(({ sheets }) => sheets)

export function filesBesideDrawings(groups: DocumentGroup[]): DocumentGroup[] {
  const rank = ({ latest }: DocumentGroup) => (latest.category === 'contract' ? 0 : 1)
  return groups.filter(({ latest }) => latest.category !== 'drawing').sort((a, b) => rank(a) - rank(b) || byTitle(a, b))
}

export function needsFilter(sheets: SheetGroup[]): boolean {
  return sheets.length > 1 && sheets.reduce((total, group) => total + group.sheets.length, 0) > manySheets
}
