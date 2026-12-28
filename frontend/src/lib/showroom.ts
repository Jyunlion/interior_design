import type { OrderedSelection, Selection, SelectionCandidateInput, Showroom, ShowroomItem, ShowroomTrip } from '../api/types.ts'
import { addDays, formatDay, taipeiDay } from './dateText.ts'
import { parseMoney } from './format.ts'
import { isOpenPlace, materialPlaces, placeStateText, type MaterialPlace } from './materialWall.ts'
import { toCaseClient } from './myWords.ts'
import type { QuickDraft } from './quickDrafts.ts'
import { selectionTitle } from './selectionDecisions.ts'
import { placeKey } from './selections.ts'

export type CandidateDraft = Omit<SelectionCandidateInput, 'price'> & { price: string; shot: string }

export type ShowroomGrouping = 'stop' | 'space'

export type WalkState = 'unseen' | 'comparing' | 'decided'

export type WalkItem = ShowroomItem & {
  key: string
  title: string
  state: WalkState
  options: Selection[]
  waiting: QuickDraft[]
  chosen?: Selection
  ordered?: OrderedMaterial
}

export type OrderedMaterial = Omit<OrderedSelection, 'selectionId'> & { spec: string; current: boolean }

export type WalkGroup = { name: string; stop: string; items: WalkItem[]; left: number }

export type PlanRow = ShowroomItem & { key: string; title: string; detail: string; open: boolean; picked: boolean }

export const priceUnits = ['片', '坪', '才', '尺', '支', '組']
export const usualItems = ['地磚', '壁磚', '木地板', '檯面', '系統板材', '面盆', '龍頭', '馬桶', '燈具', '窗簾', '油漆色']

const everyStop = '每家都看'
const noSpace = '沒寫位置'

export function readPrice(text: string): number | null {
  return text.trim() === '' ? 0 : parseMoney(text)
}

export function candidateToSend({ location, item, spec, vendor, price, unit, photoIds, chosen }: CandidateDraft): SelectionCandidateInput {
  return { location, item, spec, vendor, price: readPrice(price) ?? 0, unit, photoIds, chosen }
}

export function planRows(room: Pick<Showroom, 'selections' | 'trip' | 'day'>): PlanRow[] {
  const current = room.trip && room.trip.day >= room.day ? room.trip : null
  const listed = new Map(current?.items.map((item) => [placeKey(item), item]))
  const places = materialPlaces(room.selections, []).map((place): PlanRow => {
    const planned = listed.get(place.key)
    const open = isOpenPlace(place)
    return { key: place.key, title: place.title, location: place.location, item: place.item, stop: planned?.stop ?? '', detail: planDetail(place), open, picked: current ? planned !== undefined : open }
  })
  const known = new Set(places.map(({ key }) => key))
  const own = (current?.items ?? []).filter((item) => !known.has(placeKey(item))).map((item) => ownRow(item))
  return [...places, ...own]
}

function planDetail(place: MaterialPlace): string {
  const options = place.state === 'changing' ? place.changes.length : place.current.length
  return isOpenPlace(place) ? [placeStateText(place), options > 0 && place.state !== 'redo' && `已有 ${options} 款`].filter(Boolean).join('，') : `已定：${place.current[0].spec}`
}

export function ownRow(item: ShowroomItem): PlanRow {
  return { ...item, key: placeKey(item), title: selectionTitle(item), detail: '還沒有選項', open: true, picked: true }
}

export function tripOf(day: string, stops: string[], rows: PlanRow[]): ShowroomTrip {
  const items = rows.filter(({ picked }) => picked).map(({ location, item, stop }) => ({ location, item, stop: stops.includes(stop) ? stop : '' }))
  return { day, stops, items }
}

function optionsOf(place: MaterialPlace | undefined): Selection[] {
  if (!place) {
    return []
  }
  return place.state === 'choosing' ? place.current : place.state === 'changing' ? place.changes : []
}

export function isCandidateDraft(draft: QuickDraft): draft is QuickDraft & { value: CandidateDraft } {
  return draft.kind === 'candidate' && draft.value !== null
}

export function walkItems(trip: ShowroomTrip, selections: Selection[], drafts: QuickDraft[], holding = '', orders: OrderedSelection[] = []): WalkItem[] {
  const places = new Map(materialPlaces(selections, []).map((place) => [place.key, place]))
  const waiting = drafts.filter(isCandidateDraft).filter(({ value }) => value.shot !== holding)
  return trip.items.map((item) => {
    const key = placeKey(item)
    const place = places.get(key)
    const mine = waiting.filter(({ value }) => placeKey(value) === key).reverse()
    const options = optionsOf(place)
    const chosen = place?.state === 'decided' ? place.current[0] : undefined
    const decided = chosen !== undefined || mine.some(({ value }) => value.chosen)
    return { ...item, key, title: selectionTitle(item), options, waiting: mine, chosen, ordered: orderedAt(key, selections, orders, chosen), state: decided ? 'decided' : options.length + mine.length > 0 ? 'comparing' : 'unseen' }
  })
}

function orderedAt(key: string, selections: Selection[], orders: OrderedSelection[], chosen?: Selection): OrderedMaterial | undefined {
  const here = orders.flatMap(({ selectionId, orderedFrom, arrived }) => selections.filter((selection) => selection.id === selectionId && placeKey(selection) === key).map(({ id, spec }) => ({ spec, orderedFrom, arrived, current: id === chosen?.id })))
  return here.find(({ current }) => current) ?? here.at(-1)
}

export function orderedText({ ordered, chosen }: Pick<WalkItem, 'ordered' | 'chosen'>): string {
  if (!ordered) {
    return ''
  }
  const { spec, orderedFrom, arrived, current } = ordered
  const state = `已經${arrived ? '到貨' : '訂料'}了${orderedFrom ? `（${orderedFrom}）` : ''}`
  if (current) {
    return `這款${state}，業主想換要先問廠商`
  }
  return chosen ? `業主改選前的「${spec}」${state}，要跟廠商改單` : `原本的「${spec}」${state}，換之前先問廠商`
}

export type TripCandidates = { sent: WalkItem[]; leftOut: WalkItem[]; unpriced: WalkItem[] }

export function tripCandidates(items: WalkItem[], trip: ShowroomTrip, today: string): TripCandidates {
  const since = trip.day < today ? trip.day : today
  const offered = items.filter(({ options }) => options.length > 0)
  const sent = offered.filter(({ options }) => options.some(({ createdAt }) => taipeiDay(createdAt) >= since))
  return { sent, leftOut: offered.filter((item) => !sent.includes(item)), unpriced: sent.filter(({ options }) => options.some(({ priceDelta }) => typeof priceDelta !== 'number')) }
}

export function walkGroups(trip: ShowroomTrip, items: WalkItem[], by: ShowroomGrouping): WalkGroup[] {
  const names = by === 'stop' ? [...trip.stops, ''] : [...new Set(items.map(({ location }) => location))]
  return names
    .map((name) => {
      const own = items.filter((item) => (by === 'stop' ? item.stop : item.location) === name)
      return { name: name || (by === 'stop' ? everyStop : noSpace), stop: by === 'stop' ? name : '', items: own, left: own.filter(({ state }) => state !== 'decided').length }
    })
    .filter((group) => group.items.length > 0)
}

export function leftText(items: WalkItem[]): string {
  const comparing = items.filter(({ state }) => state === 'comparing').length
  const unseen = items.filter(({ state }) => state === 'unseen').length
  if (comparing + unseen === 0) {
    return '都定了，可以走了'
  }
  return `還差 ${comparing + unseen} 項${comparing > 0 && unseen > 0 ? `：${unseen} 項還沒看到喜歡的，${comparing} 項有候選還沒定` : comparing > 0 ? '，都有候選了' : '還沒看到喜歡的'}`
}

export function showroomMessage(room: Pick<Showroom, 'caseName' | 'clientName'>, items: WalkItem[]): string {
  const listed = items.filter(({ options }) => options.length > 0).map(({ title, options }) => `・${title} ${options.length} 款`)
  return toCaseClient({ name: room.caseName, clientName: room.clientName }, `「${room.caseName}」逛建材行看到的候選都放在這裡：\n${listed.join('\n')}\n麻煩看過，每項選一款：`, 'selection')
}

export function tripTitle(trip: ShowroomTrip | null, today: string): string {
  return trip === null || trip.day === today ? '今天去挑' : trip.day > today ? `${formatDay(trip.day)}去挑` : `${formatDay(trip.day)}去挑的`
}

export function tripDays(today: string): { label: string; day: string }[] {
  return [
    { label: '今天', day: today },
    { label: '明天', day: addDays(today, 1) },
  ]
}
