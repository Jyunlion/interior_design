import type { DrawingPlan, PlanItem, PlanPin, PlanPinKind, PlanSpots } from '../api/types.ts'
import { selectionPath } from './selections.ts'

export const planKinds: { kind: PlanPinKind; label: string }[] = [
  { kind: 'outlet', label: '插座' },
  { kind: 'cabinet', label: '櫃體' },
  { kind: 'selection', label: '選材' },
  { kind: 'punch', label: '缺失' },
  { kind: 'photo', label: '照片' },
  { kind: 'note', label: '備註' },
]

export const kindLabel = (kind: PlanPinKind) => planKinds.find((known) => known.kind === kind)?.label ?? ''

export const signedWithoutPins = '簽名確認的是圖面，不含圖釘。'

export type PlanEntry = { pin: PlanPin; item: PlanItem }

export const itemKey = ({ kind, id }: Pick<PlanItem, 'kind' | 'id'>) => `${kind}-${id}`

const removedItem = (pin: PlanPin): PlanItem => ({ kind: pin.kind, id: pin.itemId ?? 0, space: '', title: pin.note || kindLabel(pin.kind) })

export function planEntries(marks: PlanPin[], items: PlanItem[]): PlanEntry[] {
  const byKey = new Map(items.map((item) => [itemKey(item), item]))
  return marks.map((pin) => ({ pin, item: byKey.get(itemKey({ kind: pin.kind, id: pin.itemId ?? 0 })) ?? removedItem(pin) }))
}

export const itemName = ({ space, title }: Pick<PlanItem, 'space' | 'title'>) => [space, title].filter(Boolean).join(' ')

export const itemDetail = ({ space, detail = '' }: PlanItem) => [space, detail].filter(Boolean).join('・')

export const entryLabel = ({ number, kind }: PlanPin) => `${number} 號 ${kindLabel(kind)}`

export function kindCounts(marks: PlanPin[]): { kind: PlanPinKind; label: string; count: number }[] {
  return planKinds.map((known) => ({ ...known, count: marks.filter((mark) => mark.kind === known.kind).length })).filter(({ count }) => count > 0)
}

export type Choice = { item: PlanItem; here: number; elsewhere: number }

export function choicesOf(plan: Pick<DrawingPlan, 'items' | 'marks' | 'elsewhere'>, kind: PlanPinKind): Choice[] {
  const here = plan.marks.map((mark) => itemKey({ kind: mark.kind, id: mark.itemId ?? 0 }))
  const elsewhere = plan.elsewhere.map((spot) => itemKey({ kind: spot.kind, id: spot.itemId }))
  const count = (keys: string[], item: PlanItem) => keys.filter((key) => key === itemKey(item)).length
  const choices = plan.items.filter((item) => item.kind === kind).map((item) => ({ item, here: count(here, item), elsewhere: count(elsewhere, item) }))
  const placed = ({ item, here: onThis, elsewhere: onOther }: Choice) => (onThis + onOther > 0 || item.done ? 1 : 0)
  return choices.sort((a, b) => placed(a) - placed(b))
}

const needsNoPlace = (kind: PlanPinKind) => kind === 'photo' || kind === 'note'

export function unplacedItems(plan: Pick<DrawingPlan, 'items' | 'marks' | 'elsewhere'>): PlanItem[] {
  return planKinds.filter(({ kind }) => !needsNoPlace(kind)).flatMap(({ kind }) => choicesOf(plan, kind).filter(({ item, here, elsewhere }) => here + elsewhere === 0 && !item.done).map(({ item }) => item))
}

export function nextUnplaced(plan: Pick<DrawingPlan, 'items' | 'marks' | 'elsewhere'>, after: PlanPinKind): PlanItem | undefined {
  return unplacedItems(plan).find((item) => item.kind === after)
}

export function itemPath(caseId: number, { kind, id }: Pick<PlanItem, 'kind' | 'id'>): string {
  switch (kind) {
    case 'outlet':
      return `/cases/${caseId}/outlets?item=${id}`
    case 'cabinet':
      return `/cases/${caseId}/cabinets?item=${id}`
    case 'selection':
      return selectionPath(caseId, id)
    case 'punch':
      return `/cases/${caseId}?tab=punch#${punchAnchor(id)}`
    default:
      return ''
  }
}

export const punchAnchor = (id: number | '') => `punch-${id}`

export const pinsPath = (caseId: number, groupId: number, query = '') => `/cases/${caseId}/drawings/${groupId}/pins${query}`

export function spotLink(caseId: number, { drawings, spots }: PlanSpots, item: Pick<PlanItem, 'kind' | 'id'>): { to: string; placed: boolean } | null {
  const spot = spots.find(({ kind, itemId }) => kind === item.kind && itemId === item.id)
  if (spot) {
    return { to: pinsPath(caseId, spot.groupId, `?pin=${spot.pinId}`), placed: true }
  }
  const alike = (groupId: number) => spots.filter((other) => other.kind === item.kind && other.groupId === groupId).length
  const [best] = [...drawings].sort((a, b) => alike(b.groupId) - alike(a.groupId) || b.pins - a.pins)
  return best ? { to: pinsPath(caseId, best.groupId, `?item=${itemKey(item)}`), placed: false } : null
}
