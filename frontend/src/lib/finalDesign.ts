import type { FinalDesign, FinalGroup, FinalKind, FinalRecord, OpenFinalItem, ReadinessGap } from '../api/types.ts'
import { formatShortDate } from './format.ts'
import { type ListEntry, listFromFinal } from './listEntry.ts'
import { formatDay } from './dateText.ts'
import type { MessageCase } from './myWords.ts'
import { toCaseClient } from './myWords.ts'
import { itemSizesPath } from './casePlaces.ts'
import { selectionPath } from './selections.ts'
import { surfacesPath } from './surfaces.ts'

export const finalKindNames: Record<FinalKind, string> = {
  quote: '報價單',
  change_orders: '變更單',
  needs: '需求清單',
  proposal: '設計提案',
  drawings: '圖面',
  selections: '選材',
  outlets: '開關插座表',
  lights: '燈具表',
  doors: '室內門表',
  aircons: '冷氣配置表',
  cabinets: '櫃體表',
  sizes: '家電家具尺寸',
  surfaces: '面材表',
}

const settledWords: Record<FinalKind, string> = { quote: '確認', change_orders: '簽認', needs: '確認', proposal: '選定', drawings: '簽名', selections: '確認', outlets: '確認', lights: '確認', doors: '確認', aircons: '確認', cabinets: '確認', sizes: '填寫', surfaces: '選定' }

const units: Partial<Record<FinalKind, string>> = { change_orders: '張', drawings: '份', selections: '項', sizes: '項' }

const clientPageKinds: FinalKind[] = ['drawings', 'selections', 'outlets', 'lights', 'doors', 'aircons', 'cabinets']

export function kindScreen(caseId: number, kind: FinalKind, from: ListEntry): string {
  switch (kind) {
    case 'needs':
    case 'outlets':
    case 'cabinets':
    case 'lights':
    case 'doors':
    case 'aircons':
      return listFromFinal(kind, caseId, from)
    case 'proposal':
      return `/cases/${caseId}?tab=proposals`
    case 'quote':
      return `/cases/${caseId}?tab=quotes`
    case 'change_orders':
      return `/cases/${caseId}?tab=changes`
    case 'drawings':
      return `/cases/${caseId}?tab=documents`
    case 'selections':
      return `/cases/${caseId}?tab=selections`
    case 'sizes':
      return itemSizesPath(caseId)
    case 'surfaces':
      return `${surfacesPath(caseId)}?from=${from}&via=final`
  }
}

export function recordScreen(caseId: number, kind: FinalKind, record: Pick<FinalRecord, 'id'>, from: ListEntry): string {
  if (kind === 'quote') {
    return `/quotes/${record.id}`
  }
  if (kind === 'proposal') {
    return `/proposals/${record.id}`
  }
  return kind === 'change_orders' ? `/change-orders/${record.id}` : kindScreen(caseId, kind, from)
}

const gapKinds: Partial<Record<ReadinessGap['kind'], FinalKind>> = {
  quote: 'quote',
  change_order: 'change_orders',
  needs: 'needs',
  needs_review: 'needs',
  proposal: 'proposal',
  outlets: 'outlets',
  outlets_review: 'outlets',
  cabinets: 'cabinets',
  cabinets_review: 'cabinets',
  lights: 'lights',
  doors: 'doors',
  aircons: 'aircons',
  lights_review: 'lights',
  doors_review: 'doors',
  aircons_review: 'aircons',
  drawing: 'drawings',
  sizes: 'sizes',
  sizes_changed: 'sizes',
  surfaces: 'surfaces',
}

export function gapKind({ kind }: Pick<ReadinessGap, 'kind'>): FinalKind {
  return gapKinds[kind] ?? 'selections'
}

export function gapScreen(caseId: number, gap: ReadinessGap, from: ListEntry): string {
  if (gap.kind === 'selection_price' && gap.beforeSigning && gap.id) {
    return selectionPath(caseId, gap.id)
  }
  return recordScreen(caseId, gapKind(gap), { id: gap.id ?? 0 }, from)
}

export type OpenGroup = { crew: OpenFinalItem['crew']; items: OpenFinalItem[] }

export function groupByCrew(open: OpenFinalItem[]): OpenGroup[] {
  const groups: OpenGroup[] = []
  for (const item of open) {
    const last = groups.at(-1)
    if (last && last.crew?.assignmentId === item.crew?.assignmentId) {
      last.items.push(item)
    } else {
      groups.push({ crew: item.crew, items: [item] })
    }
  }
  return groups
}

export function neededText(crew: OpenFinalItem['crew'], today: string): string {
  if (!crew) {
    return '工班進場日還沒排'
  }
  return `${crew.trade} ${formatDay(crew.startsOn)}${crew.startsOn < today ? '已進場' : '進場'}`
}

export function hasUnstarted({ absent }: Pick<FinalDesign, 'absent'>): boolean {
  return absent.some((kind) => startableKinds.includes(kind))
}

const tablesInOrder: FinalKind[] = ['outlets', 'cabinets', 'selections', 'lights', 'doors', 'aircons']

export function firstTableToDo({ absent }: Pick<FinalDesign, 'absent'>): FinalKind | undefined {
  return tablesInOrder.find((kind) => absent.includes(kind))
}

function noTableStarted({ absent }: Pick<FinalDesign, 'absent'>): boolean {
  return tablesInOrder.every((kind) => absent.includes(kind))
}

export function finalHeadline({ open, settled, unsigned, absent, needsLeft = [] }: FinalDesign): string {
  if (open.length > 0) {
    return `還有 ${open.length} 件沒定`
  }
  if (needsLeft.length > 0) {
    return `還有 ${needsLeft.length} 項需求沒著落`
  }
  if (noTableStarted({ absent })) {
    return '插座、櫃體和選材還沒開始'
  }
  if (settled.length === 0) {
    return unsigned.length > 0 ? '還沒有業主確認過的內容' : '還沒有要定案的內容'
  }
  if (hasUnstarted({ absent })) {
    return '已開始的都定了'
  }
  return unsigned.length > 0 ? '請業主確認的都定了' : '都定案了'
}

export const startableKinds: FinalKind[] = ['needs', 'outlets', 'lights', 'doors', 'aircons', 'cabinets', 'sizes']

export type SettledText = { title: string; version: string; note: string; day: string }

function settledBy(kind: FinalKind, { by, inPerson }: Pick<FinalRecord, 'by' | 'inPerson'>): string {
  if (inPerson) {
    return '當面選定'
  }
  const name = kind === 'sizes' ? ({ client: '業主', designer: '設計師' }[by] ?? by) : by
  return [name, settledWords[kind]].filter(Boolean).join(kind === 'sizes' ? '' : ' ')
}

export function recordText(kind: FinalKind, record: FinalRecord): SettledText {
  return {
    title: record.title || finalKindNames[kind],
    version: record.version ? `第 ${record.version} 版` : '',
    note: [record.detail, settledBy(kind, record)].filter(Boolean).join('・'),
    day: record.at ? formatShortDate(record.at) : '',
  }
}

export function groupTitle({ kind, records }: FinalGroup): string {
  return `${finalKindNames[kind]} ${records.length} ${units[kind] ?? '份'}`
}

export function latestDay({ records }: FinalGroup): string {
  const newest = records.map(({ at }) => at ?? '').sort().at(-1)
  return newest ? `最近 ${formatShortDate(newest)}` : ''
}

export function hasClientPage(design: FinalDesign): boolean {
  return design.settled.some(({ kind }) => clientPageKinds.includes(kind))
}

function listTitle({ kind, records: [record] }: FinalGroup): string {
  const { title, version } = recordText(kind, record)
  return [title, version].filter(Boolean).join(' ')
}

export function finalDesignMessage(caseData: MessageCase, design: FinalDesign, link: string): string {
  const parts = design.settled
    .filter(({ kind }) => clientPageKinds.includes(kind))
    .map((group) => (units[group.kind] ? groupTitle(group) : listTitle(group)))
  const later = design.open.length > 0 ? '還沒定的，等您確認後也會出現在同一頁。' : ''
  return toCaseClient(caseData, `「${caseData.name}」目前定案的內容整理好了：${parts.join('、')}。每個空間選了什麼、做多大都在這一頁，可以列印留存。${later}\n${link}`)
}
