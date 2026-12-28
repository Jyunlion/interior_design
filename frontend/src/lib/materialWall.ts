import type { MaterialOrder, Selection } from '../api/types.ts'
import { formatAmount } from './format.ts'
import { materialOrderArrived } from './materialOrders.ts'
import { currentOptions, placeKey, priceOwed } from './selections.ts'
import type { PlaceStage } from './selections.ts'
import { selectionTitle } from './selectionDecisions.ts'

export type PlaceState = PlaceStage | 'ordered' | 'arrived'

export type MaterialPlace = {
  id: number
  key: string
  location: string
  item: string
  title: string
  trade: string
  state: PlaceState
  current: Selection[]
  changes: Selection[]
  earlier: Selection[]
  orders: MaterialOrder[]
}

export type WallGrouping = 'space' | 'trade'

export type PlaceGroup = { name: string; places: MaterialPlace[]; decided: number }

export const placeStateLabels: Record<PlaceState, string> = {
  choosing: '業主還在選',
  changing: '業主想換',
  redo: '要補新選項',
  decided: '已定',
  ordered: '已下訂',
  arrived: '到貨',
  passed: '業主沒選',
}

export function placeStateText({ state, current }: Pick<MaterialPlace, 'state' | 'current'>): string {
  return state === 'choosing' && current.every(({ unasked }) => unasked) ? '還沒請業主選' : placeStateLabels[state]
}

const noGroupNames: Record<WallGrouping, string> = { space: '沒寫位置', trade: '沒設工種' }

export function isOpenPlace({ state }: Pick<MaterialPlace, 'state'>): boolean {
  return state === 'choosing' || state === 'changing' || state === 'redo'
}

function orderedState(orders: MaterialOrder[]): PlaceState {
  if (orders.length === 0) {
    return 'decided'
  }
  return orders.every(materialOrderArrived) ? 'arrived' : 'ordered'
}

export function materialPlaces(selections: Selection[], orders: MaterialOrder[]): MaterialPlace[] {
  const places = new Map<string, Selection[]>()
  for (const selection of [...selections].sort((a, b) => a.id - b.id)) {
    places.set(placeKey(selection), [...(places.get(placeKey(selection)) ?? []), selection])
  }
  return [...places].map(([key, rows]) => {
    const { stage, current, changes = [] } = currentOptions(rows)
    const [first] = current
    const placed = orders.filter(({ selectionId }) => current.some(({ id }) => id === selectionId))
    return {
      id: rows[0].id,
      key,
      location: first.location,
      item: first.item,
      title: selectionTitle(first),
      trade: current.find(({ trade }) => trade)?.trade ?? '',
      state: stage === 'decided' ? orderedState(placed) : stage,
      current,
      changes,
      earlier: rows.filter((row) => !current.includes(row) && !changes.includes(row)).reverse(),
      orders: placed,
    }
  })
}

export function groupPlaces(places: MaterialPlace[], by: WallGrouping): PlaceGroup[] {
  const groups = new Map<string, MaterialPlace[]>()
  for (const place of places) {
    const name = (by === 'space' ? place.location : place.trade).trim()
    groups.set(name, [...(groups.get(name) ?? []), place])
  }
  const named = [...groups].filter(([name]) => name !== '')
  const unnamed = [...groups].filter(([name]) => name === '')
  return [...named, ...unnamed].map(([name, listed]) => ({
    name: name || noGroupNames[by],
    places: listed,
    decided: listed.filter((place) => !isOpenPlace(place)).length,
  }))
}

export function rowsOf({ current, changes, earlier }: Pick<MaterialPlace, 'current' | 'changes' | 'earlier'>): Selection[] {
  return [...current, ...changes, ...earlier]
}

export function placeOfSelection(places: MaterialPlace[], selectionId: number): MaterialPlace | undefined {
  return places.find((place) => rowsOf(place).some(({ id }) => id === selectionId))
}

export function specsText({ current }: Pick<MaterialPlace, 'current'>): string {
  return current.map(({ spec }) => spec).join('、')
}

export function photographable({ state, current }: Pick<MaterialPlace, 'state' | 'current'>): Selection | undefined {
  return state === 'choosing' && current.length === 1 && current[0].photoIds.length === 0 ? current[0] : undefined
}

export function leadTimeText(leadDays: number | undefined): string {
  if (leadDays === undefined) {
    return ''
  }
  return leadDays === 0 ? '現貨' : `交期 ${leadDays} 天`
}

const groupingKey = 'selectionsWallBy'

export function rememberedGrouping(): WallGrouping {
  try {
    return localStorage.getItem(groupingKey) === 'trade' ? 'trade' : 'space'
  } catch {
    return 'space'
  }
}

export function rememberGrouping(by: WallGrouping): void {
  try {
    localStorage.setItem(groupingKey, by)
  } catch {
    return
  }
}

export function decidedPrice({ current: [first] }: Pick<MaterialPlace, 'current'>): { text: string; open: boolean } | null {
  if (first.clientBuys) {
    return first.status === 'confirmed' ? { text: '業主自己買', open: false } : null
  }
  const owed = first.changeOrderId || first.priceSettled ? 0 : priceOwed(first)
  const amount = owed || (first.priceDelta ?? 0)
  return first.status === 'confirmed' && amount !== 0 ? { text: `${amount > 0 ? '+' : '−'}${formatAmount(Math.abs(amount))}`, open: owed !== 0 } : null
}
