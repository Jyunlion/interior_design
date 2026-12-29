import type { LineItem, Selection, SelectionQuoted } from '../api/types.ts'
import { normalizedName } from './catalogSuggestions.ts'
import { formatMoney, lineAmount, parseMoney, parseQuantity } from './format.ts'
import { wholeHome } from './clientList.ts'
import { maxItemSpace, unassignedSpace } from './itemSpaces.ts'
import { draftAmount, insertInSiteOrder, itemProblem, productKey, toDraftItems, usualPriceOf, type DraftItem } from './items.ts'
import { rowsOf, type MaterialPlace } from './materialWall.ts'
import { priceOwed } from './selections.ts'
import { exactUnitPrice } from './selectionSwap.ts'
import { sameTrade } from './tradeKey.ts'

export type QuotePick = { selection: Selection; target: number; replaced: { id: number; spec: string }[] }

export type InQuote =
  | { state: 'none' }
  | { state: 'placed' | 'unpriced'; quoted: SelectionQuoted }
  | { state: 'open' | 'left'; pick: QuotePick }
  | { state: 'changed'; quoted: SelectionQuoted; pick: QuotePick }

export function placeInQuote(place: Pick<MaterialPlace, 'state' | 'current' | 'changes' | 'earlier'>): InQuote {
  const rows = rowsOf(place)
  const inQuote = rows.find(({ quoted }) => quoted)
  const quoted = inQuote?.quoted
  const [first] = place.current
  const decided = place.state === 'decided' || place.state === 'ordered' || place.state === 'arrived'
  if (quoted && (quoted.signed || !decided)) {
    return first.quoted || !decided ? { state: 'placed', quoted } : { state: 'none' }
  }
  if (!decided || first.changeOrderId) {
    return { state: 'none' }
  }
  if (!quoted) {
    const target = priceOwed(first)
    return target === 0 || first.priceSettled ? { state: 'none' } : { state: first.leftQuote ? 'left' : 'open', pick: { selection: first, target, replaced: [] } }
  }
  const replaced = [{ id: inQuote.id, spec: inQuote.spec }]
  if (inQuote === first) {
    const target = priceOwed(first)
    return target === quoted.delta ? { state: 'placed', quoted } : { state: 'changed', quoted, pick: { selection: first, target, replaced } }
  }
  if (typeof first.priceDelta !== 'number') {
    return { state: 'unpriced', quoted }
  }
  return first.priceSettled ? { state: 'none' } : { state: 'changed', quoted, pick: { selection: first, target: priceOwed(first) + quoted.delta, replaced } }
}

export const separateLine = 'separate'

export type QuoteSpot = { key: string; line: DraftItem; matches: boolean; amount: number; unitDelta: number }

export type QuoteChange = { key: string; name: string; before: number | null; after: number | null; details: string[] }

function isDifferenceLine({ selectionId, selectionPrice }: DraftItem, { replaced, selection }: QuotePick): boolean {
  return selectionPrice?.unitDelta === 0 && [...replaced, selection].some(({ id }) => id === selectionId)
}

function movedUsual(before: DraftItem, after: DraftItem, delta: number): DraftItem {
  const usual = usualPriceOf(before)
  return usual > 0 ? { ...after, usual: { price: usual + delta, of: productKey(after) } } : after
}

export function withoutPick(drafts: DraftItem[], { replaced, selection }: QuotePick): DraftItem[] {
  const specs = new Map([...replaced, selection].map(({ id, spec }) => [id, spec]))
  return drafts.flatMap((draft) => {
    const { selectionId = 0, selectionPrice } = draft
    if (!selectionPrice || !specs.has(selectionId)) {
      return [draft]
    }
    if (selectionPrice.unitDelta === 0) {
      return []
    }
    const { selectionId: _, selectionPrice: __, ...plain } = draft
    const price = Math.max((parseMoney(draft.unitPrice) ?? 0) - selectionPrice.unitDelta, 0)
    return [movedUsual(draft, { ...plain, unitPrice: String(price), brandModel: draft.brandModel === specs.get(selectionId) ? selectionPrice.specBefore : draft.brandModel }, -selectionPrice.unitDelta)]
  })
}

const wholeHomeSpaces = [wholeHome, '全屋', unassignedSpace]

export function itemSpace(location: string): string {
  const space = location.trim().split(/\s+/).join(' ')
  return wholeHomeSpaces.includes(space) || [...space].length > maxItemSpace ? '' : space
}

export function describes({ location, item, trade }: Selection, line: DraftItem): boolean {
  const [wanted, name, space] = [normalizedName(item), normalizedName(line.name), normalizedName(itemSpace(location))]
  const lineSpace = normalizedName(line.space ?? '')
  const samePlace = lineSpace === space || (lineSpace === '' && name.includes(space))
  return samePlace && wanted !== '' && name !== '' && (trade.trim() === '' || sameTrade(line.trade, trade)) && (name.includes(wanted) || wanted.includes(name))
}

function spotOf(line: DraftItem, pick: QuotePick): QuoteSpot | null {
  const quantity = parseQuantity(line.quantity) ?? 0
  const price = parseMoney(line.unitPrice)
  if (line.deduction || line.selectionPrice || itemProblem(line) || price === null) {
    return null
  }
  const unitDelta = Math.sign(pick.target) * Math.round((Math.abs(pick.target) * 1000) / quantity)
  if (unitDelta === 0 || price + unitDelta < 0) {
    return null
  }
  return { key: line.key, line, matches: describes(pick.selection, line), amount: lineAmount(quantity, price + unitDelta) - lineAmount(quantity, price), unitDelta }
}

export function quoteSpots(drafts: DraftItem[], pick: QuotePick): QuoteSpot[] {
  const spots = pick.target === 0 ? [] : withoutPick(drafts, pick).flatMap((line) => spotOf(line, pick) ?? [])
  const matching = spots.filter(({ matches }) => matches)
  if (pick.target > 0) {
    return matching
  }
  const sameWork = spots.filter(({ matches, line }) => !matches && sameTrade(line.trade, pick.selection.trade))
  return [...matching, ...sameWork, ...spots.filter((spot) => !matching.includes(spot) && !sameWork.includes(spot))]
}

export function usualSpot(drafts: DraftItem[], spots: QuoteSpot[], pick: QuotePick): string {
  const matching = spots.filter(({ matches }) => matches)
  const linked = matching.find(({ key }) => drafts.some((draft) => draft.key === key && draft.selectionPrice))
  const wasSeparate = drafts.some((line) => isDifferenceLine(line, pick))
  const [only] = matching
  if (pick.target > 0) {
    return linked?.key ?? (!wasSeparate && matching.length === 1 && only.amount === pick.target ? only.key : separateLine)
  }
  return linked?.key ?? (matching.length === 1 ? only.key : '')
}

function differenceLine({ selection, target }: QuotePick): DraftItem {
  const { location, item, trade, spec, quantityMilli = 0, unit = '' } = selection
  const space = itemSpace(location)
  const each = exactUnitPrice(target, quantityMilli)
  const line: LineItem = {
    trade,
    name: `${[space ? '' : location, item].filter(Boolean).join(' ')} 選材價差`,
    unit: each === null ? '式' : unit,
    quantityMilli: each === null ? 1000 : quantityMilli,
    unitPrice: each ?? target,
    brandModel: spec,
    note: '',
    selectionId: selection.id,
    selectionDelta: target,
    ...(space ? { space } : {}),
  }
  return toDraftItems([line])[0]
}

export function draftsWithPick(drafts: DraftItem[], pick: QuotePick, spotKey: string): DraftItem[] {
  const cleaned = withoutPick(drafts, pick)
  if (pick.target === 0) {
    return cleaned
  }
  if (spotKey === separateLine) {
    const added = differenceLine(pick)
    const earlier = drafts.find((line) => isDifferenceLine(line, pick))
    return earlier ? drafts.map((line) => (line === earlier ? { ...added, key: line.key } : line)) : insertInSiteOrder(cleaned, [added])
  }
  const spot = quoteSpots(drafts, pick).find(({ key }) => key === spotKey)
  return cleaned.map((line) =>
    line.key === spot?.key
      ? movedUsual(
          line,
          {
            ...line,
            unitPrice: String((parseMoney(line.unitPrice) ?? 0) + spot.unitDelta),
            brandModel: pick.selection.spec,
            selectionId: pick.selection.id,
            selectionPrice: { delta: pick.target, unitDelta: spot.unitDelta, specBefore: line.brandModel },
          },
          spot.unitDelta,
        )
      : line,
  )
}

function detailsOf(before: DraftItem, after: DraftItem): string[] {
  const price = ({ unitPrice }: DraftItem) => formatMoney(parseMoney(unitPrice) ?? 0)
  return [
    before.unitPrice !== after.unitPrice && `每${after.unit} ${price(before)} → ${price(after)}`,
    before.brandModel !== after.brandModel && `規格 ${before.brandModel || '沒寫'} → ${after.brandModel || '沒寫'}`,
  ].filter((text): text is string => Boolean(text))
}

function nameOf({ space, name }: DraftItem): string {
  return [space?.trim(), name.trim()].filter(Boolean).join('・')
}

export function quoteChanges(before: DraftItem[], after: DraftItem[]): QuoteChange[] {
  const kept = after.flatMap((line): QuoteChange[] => {
    const old = before.find(({ key }) => key === line.key)
    if (!old) {
      return [{ key: line.key, name: nameOf(line), before: null, after: draftAmount(line), details: line.brandModel ? [line.brandModel] : [] }]
    }
    const details = detailsOf(old, line)
    return details.length > 0 ? [{ key: line.key, name: nameOf(line), before: draftAmount(old), after: draftAmount(line), details }] : []
  })
  const gone = before.filter((line) => line.selectionPrice && !after.some(({ key }) => key === line.key))
  return [...gone.map((line) => ({ key: line.key, name: nameOf(line), before: draftAmount(line), after: null, details: [] })), ...kept]
}
