import type { FinalDesign, FinalGroup, FinalKind, FinalRecord, OpenFinalItem, ReadinessGap } from '../api/types.ts'
import { clientGreeting, type MessageCase } from './clientMessages.ts'
import { formatShortDate } from './format.ts'
import { itemSizesPath } from './itemSizes.ts'
import { type ListEntry, listFromFinal } from './listEntry.ts'
import { formatDay } from './schedule.ts'

export const finalKindNames: Record<FinalKind, string> = {
  quote: '報價單',
  change_orders: '變更單',
  needs: '需求清單',
  proposal: '設計提案',
  drawings: '圖面',
  selections: '選材',
  outlets: '開關插座表',
  cabinets: '櫃體表',
  sizes: '家電家具尺寸',
}

const settledWords: Record<FinalKind, string> = { quote: '確認', change_orders: '簽認', needs: '確認', proposal: '選定', drawings: '簽名', selections: '確認', outlets: '確認', cabinets: '確認', sizes: '填寫' }

const units: Partial<Record<FinalKind, string>> = { change_orders: '張', drawings: '份', selections: '項', sizes: '項' }

const clientPageKinds: FinalKind[] = ['drawings', 'selections', 'outlets', 'cabinets']

export function kindScreen(caseId: number, kind: FinalKind, from: ListEntry): string {
  switch (kind) {
    case 'needs':
    case 'outlets':
    case 'cabinets':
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
  drawing: 'drawings',
  sizes: 'sizes',
  sizes_changed: 'sizes',
}

export function gapScreen(caseId: number, gap: ReadinessGap, from: ListEntry): string {
  return recordScreen(caseId, gapKinds[gap.kind] ?? 'selections', { id: gap.id ?? 0 }, from)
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
    return '還沒排到要用的工班'
  }
  return `${crew.trade} ${formatDay(crew.startsOn)}${crew.startsOn < today ? '已進場' : '進場'}`
}

export function finalHeadline({ open, settled, unsigned }: FinalDesign): string {
  if (open.length > 0) {
    return `還有 ${open.length} 件沒定`
  }
  if (settled.length === 0) {
    return unsigned.length > 0 ? '還沒有業主確認過的內容' : '還沒有要定案的內容'
  }
  return unsigned.length > 0 ? '請業主確認的都定了' : '都定案了'
}

export const startableKinds: FinalKind[] = ['needs', 'outlets', 'cabinets', 'sizes']

const listsReachedFromHere: FinalKind[] = ['outlets', 'cabinets']

export function finalRow(design: FinalDesign, today: string): { title: string; detail: string } {
  const unlisted = design.absent.filter((kind) => listsReachedFromHere.includes(kind)).map((kind) => finalKindNames[kind])
  const crew = design.open[0]?.crew
  const settled = design.settled.map(({ kind }) => finalKindNames[kind])
  const started = design.open.length + design.settled.length > 0
  const notStarted = [unlisted.length > 0 && `還沒列${unlisted.join('、')}`, design.absent.includes('sizes') && '還沒問家電尺寸'].filter(Boolean).join('，')
  const parts = [
    crew ? `最早要用到的是${neededText(crew, today)}` : settled.length > 0 && `已定案：${settled.join('、')}`,
    notStarted,
  ]
  return { title: started ? `定案總覽：${finalHeadline(design)}` : '定案總覽', detail: parts.filter(Boolean).join('；') }
}

function settledBy(kind: FinalKind, { by, at }: Pick<FinalRecord, 'by' | 'at'>): string {
  const name = kind === 'sizes' ? { client: '業主', designer: '設計師' }[by] ?? by : by
  return [name, at && formatShortDate(at), settledWords[kind]].filter(Boolean).join(' ')
}

export function recordText(kind: FinalKind, record: FinalRecord): { title: string; note: string } {
  return { title: [record.title || finalKindNames[kind], record.version && `第 ${record.version} 版`].filter(Boolean).join(' '), note: [record.detail, settledBy(kind, record)].filter(Boolean).join('・') }
}

export function groupTitle({ kind, records }: FinalGroup): string {
  return `${finalKindNames[kind]} ${records.length} ${units[kind] ?? '份'}`
}

export function latestText({ kind, records }: FinalGroup): string {
  const latest = records.reduce((newest, record) => ((record.at ?? '') > (newest.at ?? '') ? record : newest))
  return `最近 ${settledBy(kind, latest)}`
}

export function hasClientPage(design: FinalDesign): boolean {
  return design.settled.some(({ kind }) => clientPageKinds.includes(kind))
}

export function finalDesignMessage(caseData: MessageCase, design: FinalDesign, link: string): string {
  const parts = design.settled
    .filter(({ kind }) => clientPageKinds.includes(kind))
    .map((group) => (units[group.kind] ? groupTitle(group) : recordText(group.kind, group.records[0]).title))
  const later = design.open.length > 0 ? '還沒定的，等您確認後也會出現在同一頁。' : ''
  return `${clientGreeting(caseData)}，「${caseData.name}」目前定案的內容整理好了：${parts.join('、')}。每個空間選了什麼、做多大都在這一頁，可以列印留存。${later}\n${link}`
}
