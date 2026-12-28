import type { Selection, SelectionInput } from '../api/types.ts'
import { changeOrderOutcome } from './crewIssues.ts'
import { selectionTitle } from './selectionDecisions.ts'
import { optionLetter } from './format.ts'

export const emptySelection: SelectionInput = { location: '', item: '', spec: '', note: '', trade: '', photoIds: [], priceDelta: null }

export type SelectionGroup = { key: string; title: string; options: Selection[]; original?: Selection }

export function placeKey(selection: Pick<Selection, 'location' | 'item'>): string {
  return `${selection.location}\u0000${selection.item}`
}

export function draftGroups(selections: Selection[]): SelectionGroup[] {
  const groups = new Map<string, SelectionGroup>()
  const places = progressByPlace(selections)
  for (const selection of selections) {
    if (selection.status !== 'draft') {
      continue
    }
    const key = placeKey(selection)
    const group = groups.get(key) ?? { key, title: selectionTitle(selection), options: [], ...beingReplaced(places.get(key)) }
    group.options.push(selection)
    groups.set(key, group)
  }
  return [...groups.values()]
}

export function optionLabels(selections: Selection[]): Map<number, string> {
  const labels = new Map<number, string>()
  for (const group of draftGroups(selections)) {
    if (group.options.length > 1) {
      group.options.forEach((option, index) => labels.set(option.id, `選項 ${optionLetter(index)}`))
    }
  }
  return labels
}

type PlaceProgress = { waiting: boolean; confirmed?: Selection; rejected?: Selection; kept?: Selection }

function answeredAfter(a: Selection, aAt: string | null | undefined, b: Selection, bAt: string | null | undefined): boolean {
  const difference = Date.parse(aAt ?? '') - Date.parse(bAt ?? '')
  return difference ? difference > 0 : a.id > b.id
}

function progressByPlace(selections: Selection[]): Map<string, PlaceProgress> {
  const places = new Map<string, PlaceProgress>()
  for (const selection of selections) {
    const key = placeKey(selection)
    const place = places.get(key) ?? { waiting: false }
    if (selection.status === 'draft') {
      place.waiting = true
    } else if (selection.status === 'confirmed' && (!place.confirmed || answeredAfter(selection, selection.confirmedAt, place.confirmed, place.confirmed.confirmedAt))) {
      place.confirmed = selection
    } else if (selection.status === 'rejected' && (!place.rejected || answeredAfter(selection, selection.rejectedAt, place.rejected, place.rejected.rejectedAt))) {
      place.rejected = selection
    } else if (keptOriginal(selection) && (!place.kept || answeredAfter(selection, selection.rejectedAt, place.kept, place.kept.rejectedAt))) {
      place.kept = selection
    }
    places.set(key, place)
  }
  return places
}

export function keptOriginal({ status, rejectedAt }: Pick<Selection, 'status' | 'rejectedAt'>): boolean {
  return status === 'declined' && Boolean(rejectedAt)
}

function beingReplaced(place: PlaceProgress | undefined): { original?: Selection } {
  const changing = place?.waiting && place.confirmed && (!place.rejected || answeredAfter(place.confirmed, place.confirmed.confirmedAt, place.rejected, place.rejected.rejectedAt))
  return changing ? { original: place.confirmed } : {}
}

export function keptPlaces(selections: Selection[]): Selection[] {
  return [...progressByPlace(selections).values()].flatMap(({ waiting, confirmed, kept }) =>
    kept && confirmed && !waiting && answeredAfter(kept, kept.rejectedAt, confirmed, confirmed.confirmedAt) ? [kept] : [],
  )
}

export function replacedBy(selections: Selection[], selection: Selection): Selection | undefined {
  const earlier = selections.filter(
    (other) => other.status === 'confirmed' && other.id !== selection.id && placeKey(other) === placeKey(selection) && answeredAfter(selection, selection.confirmedAt, other, other.confirmedAt),
  )
  return earlier.sort((a, b) => (answeredAfter(a, a.confirmedAt, b, b.confirmedAt) ? -1 : 1))[0]
}

export function replacedIds(selections: Selection[]): Set<number> {
  return new Set(selections.filter(({ status }) => status === 'confirmed').flatMap((selection) => replacedBy(selections, selection)?.id ?? []))
}

export function priceOwed({ priceDelta, priceCovered = 0 }: Pick<Selection, 'priceDelta' | 'priceCovered'>): number {
  return typeof priceDelta === 'number' ? priceDelta - priceCovered : 0
}

function wantsOtherOptions({ waiting, confirmed, rejected }: PlaceProgress): boolean {
  return !waiting && rejected !== undefined && (!confirmed || answeredAfter(rejected, rejected.rejectedAt, confirmed, confirmed.confirmedAt))
}

export function openPriceNote(selection: Selection, signed: boolean): string {
  const { priceSettled, changeOrderId, changeOrderNumber, changeOrderStatus } = selection
  if (changeOrderId) {
    return changeOrderStatus === 'approved' ? '' : changeOrderOutcome({ changeOrderNumber: changeOrderNumber ?? 0, changeOrderStatus: changeOrderStatus ?? '' })
  }
  if (priceSettled) {
    return signed ? '價差不另開變更單' : '價差不算進報價'
  }
  return priceOwed(selection) ? (signed ? '價差還沒開變更單' : '價差還沒放進報價') : ''
}

export type PlaceStage = 'choosing' | 'changing' | 'redo' | 'decided' | 'passed'

export function currentOptions(rows: Selection[]): { stage: PlaceStage; current: Selection[]; changes?: Selection[] } {
  const [progress] = progressByPlace(rows).values()
  const { original } = beingReplaced(progress)
  if (original) {
    return { stage: 'changing', current: [original], changes: rows.filter(({ status }) => status === 'draft') }
  }
  if (progress.waiting) {
    return { stage: 'choosing', current: rows.filter(({ status }) => status === 'draft') }
  }
  if (progress.rejected && wantsOtherOptions(progress)) {
    const { rejectedAt } = progress.rejected
    return { stage: 'redo', current: rows.filter((row) => row.status === 'rejected' && row.rejectedAt === rejectedAt) }
  }
  return progress.confirmed ? { stage: 'decided', current: [progress.confirmed] } : { stage: 'passed', current: rows.slice(-1) }
}

export function selectionAnchor(selectionId: number): string {
  return `selection-${selectionId}`
}

export function selectionPath(caseId: number, selectionId: number): string {
  return `/cases/${caseId}?tab=selections#${selectionAnchor(selectionId)}`
}

export function rejectedPlaces(selections: Selection[]): Selection[] {
  return [...progressByPlace(selections).values()].flatMap((place) => (place.rejected && wantsOtherOptions(place) ? [place.rejected] : []))
}

export function lastRejection(selections: Selection[], group: SelectionGroup): Selection | undefined {
  const place = progressByPlace(selections).get(group.key)
  return place && wantsOtherOptions({ ...place, waiting: false }) ? place.rejected : undefined
}

export function orderableSelections(selections: Selection[], linkedId: number | null): Selection[] {
  const current = new Set([...progressByPlace(selections).values()].flatMap((place) => (place.confirmed && (!place.waiting || beingReplaced(place).original) && !wantsOtherOptions(place) ? [place.confirmed.id] : [])))
  return selections.filter((selection) => current.has(selection.id) || selection.id === linkedId)
}

export function unbilledDifferences(selections: Selection[]): Selection[] {
  return [...progressByPlace(selections).values()].flatMap((place) =>
    place.confirmed && !place.waiting && !wantsOtherOptions(place) && priceOwed(place.confirmed) !== 0 && !place.confirmed.changeOrderId && !place.confirmed.priceSettled ? [place.confirmed] : [],
  )
}

export function earlierChangeOrder(selections: Selection[], selection: Selection): number | undefined {
  return selections.findLast((other) => other.id !== selection.id && placeKey(other) === placeKey(selection) && other.changeOrderId && other.changeOrderStatus !== 'rejected')?.changeOrderNumber
}

export function openItemsAt(selections: Selection[], location: string): string[] {
  const place = location.trim()
  if (!place) {
    return []
  }
  const open = [...selections.filter((selection) => selection.status === 'draft'), ...rejectedPlaces(selections)]
  return [...new Set(open.filter((selection) => selection.location === place).map((selection) => selection.item))]
}

export function selectionsFromChangeOrder(selections: Selection[], orderId: number): Selection[] {
  return selections.filter((selection) => selection.changeOrderId === orderId)
}

export function canTakeBack(selection: Selection): boolean {
  return Boolean(selection.takeBackUntil) && Date.parse(selection.takeBackUntil ?? '') > Date.now()
}

const takeBackBlockedTexts: Record<NonNullable<Selection['takeBackBlocked']>, string> = {
  change_order: '這一項的變更單已經傳給您，所以不能在這裡收回。要更改請直接跟設計師說。',
  arranged: '設計師已經照這個選擇往下安排了。想換也可以，請直接跟設計師說，時間和費用有沒有影響會先跟您確認。',
  expired: '回覆超過 24 小時，已經不能在這裡收回。要更改請用 LINE 傳訊息給設計師。',
}

export function takeBackBlockedText(selection: Selection): string {
  const reason = selection.takeBackBlocked ?? (selection.takeBackUntil && !canTakeBack(selection) ? 'expired' : undefined)
  return reason ? takeBackBlockedTexts[reason] : ''
}

export type TakeBackSummary = { until: string; open: string[]; blocked: { reason: string; titles: string[] }[] }

export function takeBackSummary(answered: Selection[]): TakeBackSummary {
  const open = answered.filter(canTakeBack)
  const titlesOf = (selections: Selection[]) => [...new Set(selections.map(selectionTitle))]
  const closed = answered.filter((selection) => !canTakeBack(selection) && takeBackBlockedText(selection))
  const reasons = [...new Set(closed.map(takeBackBlockedText))]
  return {
    until: open.map((selection) => selection.takeBackUntil ?? '').sort()[0] ?? '',
    open: titlesOf(open),
    blocked: reasons.map((reason) => ({ reason, titles: titlesOf(closed.filter((selection) => takeBackBlockedText(selection) === reason)) })),
  }
}

export function newestConfirmedFirst(selections: Selection[]): Selection[] {
  return selections.filter(({ status }) => status === 'confirmed').sort((a, b) => Date.parse(b.confirmedAt ?? '') - Date.parse(a.confirmedAt ?? '') || 0)
}

export function clientBuysAt(selections: Selection[], { location, item }: Pick<Selection, 'location' | 'item'>): boolean {
  return selections.some((selection) => selection.clientBuys && selection.location === location.trim() && selection.item === item.trim())
}
