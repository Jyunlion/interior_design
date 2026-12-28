import { describe, expect, it } from 'vitest'
import type { LineItem, Selection } from '../api/types.ts'
import { draftAmount, toDraftItems, toLineItems, type DraftItem } from './items.ts'
import { materialPlaces, placeStateText } from './materialWall.ts'
import { draftsWithPick, placeInQuote, quoteChanges, quoteSpots, separateLine, usualSpot, type QuotePick } from './selectionQuote.ts'

const line = (more: Partial<LineItem>): LineItem => ({ trade: '木作', space: '客廳', name: '超耐磨地板', unit: '坪', quantityMilli: 10_000, unitPrice: 4000, brandModel: '超耐磨', note: '', ...more })
const wall = line({ trade: '泥作', space: '主浴', name: '壁磚', quantityMilli: 7000, unitPrice: 5000, brandModel: '亮面白' })
const chosen = (id: number, more: Partial<Selection> = {}): Selection => ({
  id, caseId: 7, location: '客廳', item: '地板', spec: '海島型', note: '', trade: '木作', photoIds: [], priceDelta: 12_000, status: 'confirmed', confirmedAt: `2026-12-2${id}T00:00:00Z`, confirmedBy: '', createdAt: '', ...more,
})
const pickOf = (selection: Selection, target = selection.priceDelta ?? 0, replaced: QuotePick['replaced'] = []): QuotePick => ({ selection, target, replaced })
const total = (drafts: DraftItem[]) => drafts.reduce((sum, draft) => sum + draftAmount(draft), 0)
const usual = (drafts: DraftItem[], pick: QuotePick) => usualSpot(drafts, quoteSpots(drafts, pick), pick)
const quoted = (delta: number) => ({ quoteId: 4, version: 1, delta, line: '超耐磨地板' })
const stateOf = (...rows: Selection[]) => placeInQuote(materialPlaces(rows, [])[0])

describe('putting a chosen material into the quote', () => {
  it('changes the one matching row, and remembers what it was', () => {
    const drafts = toDraftItems([line({}), wall])
    const pick = pickOf(chosen(1))
    const after = draftsWithPick(drafts, pick, usual(drafts, pick))
    expect(toLineItems(after).items[0]).toMatchObject({ unitPrice: 5200, brandModel: '海島型', selectionId: 1, selectionDelta: 12_000, selectionUnitDelta: 1200, selectionSpecBefore: '超耐磨' })
    expect(quoteChanges(drafts, after)).toMatchObject([{ name: '客廳・超耐磨地板', before: 40_000, after: 52_000 }])
    expect(toDraftItems(toLineItems(after).items)[0].selectionPrice).toEqual({ delta: 12_000, unitDelta: 1200, specBefore: '超耐磨' })
  })

  it('keeps a row that was lowered for this client lowered by the same amount', () => {
    const drafts = toDraftItems([line({ unitPrice: 3600, usualPrice: 4000 })])
    const picked = draftsWithPick(drafts, pickOf(chosen(1)), drafts[0].key)
    expect(toLineItems(picked).items[0]).toMatchObject({ unitPrice: 4800, usualPrice: 5200, brandModel: '海島型' })
    expect(toLineItems(draftsWithPick(picked, pickOf(chosen(1), 0), '')).items).toEqual([line({ unitPrice: 3600, usualPrice: 4000 })])
  })

  it('adds a row of its own when no row matches, several match or the price would not come out exactly', () => {
    const lamp = pickOf(chosen(1, { item: '主燈', trade: '燈具', priceDelta: 8600 }))
    const drafts = toDraftItems([line({}), wall])
    expect(usual(drafts, lamp)).toBe(separateLine)
    expect(toLineItems(draftsWithPick(drafts, lamp, separateLine)).items[2]).toMatchObject({ space: '客廳', name: '主燈 選材價差', quantityMilli: 1000, unitPrice: 8600, selectionId: 1, selectionUnitDelta: 0 })
    const twice = toDraftItems([line({}), line({ name: '地板收邊' })])
    expect(usual(twice, pickOf(chosen(1)))).toBe(separateLine)
    const odd = toDraftItems([line({ quantityMilli: 7000 })])
    expect(usual(odd, pickOf(chosen(1)))).toBe(separateLine)
    expect(quoteSpots(odd, pickOf(chosen(1)))[0].amount).toBe(11_998)
  })

  it('takes a cheaper choice off a row, never as a negative row', () => {
    const drafts = toDraftItems([line({}), wall, line({ trade: '其他', space: '', name: '清潔', unit: '式', quantityMilli: 1000, unitPrice: 500 })])
    const tile = pickOf(chosen(1, { location: '主浴', item: '壁磚', trade: '泥作', priceDelta: -3500 }))
    expect(total(draftsWithPick(drafts, tile, usual(drafts, tile)))).toBe(total(drafts) - 3500)
    const lamp = pickOf(chosen(1, { item: '主燈', trade: '燈具', priceDelta: -3500 }))
    expect(usual(drafts, lamp)).toBe('')
    expect(quoteSpots(drafts, lamp).map(({ line: { name } }) => name)).toEqual(['超耐磨地板', '壁磚'])
  })

  it('moves the row to the next choice, and puts it back when the choice is already in the quote', () => {
    const original = toDraftItems([line({})])
    const first = draftsWithPick(original, pickOf(chosen(1)), original[0].key)
    const replaced = [{ id: 1, spec: '海島型' }]
    const next = pickOf(chosen(2, { spec: '人字拼' }), 20_000, replaced)
    expect(usual(first, next)).toBe(original[0].key)
    expect(toLineItems(draftsWithPick(first, next, original[0].key)).items).toMatchObject([{ unitPrice: 6000, brandModel: '人字拼', selectionId: 2, selectionSpecBefore: '超耐磨' }])
    expect(toLineItems(draftsWithPick(first, pickOf(chosen(2, { spec: '超耐磨' }), 0, replaced), '')).items).toEqual([line({})])
    const own = draftsWithPick(original, pickOf(chosen(1)), separateLine)
    expect(usual(own, next)).toBe(separateLine)
    expect(total(draftsWithPick(own, next, separateLine))).toBe(60_000)
    expect(draftsWithPick(own, pickOf(chosen(2), 0, replaced), '')).toEqual(original)
  })

  it('never adds the same choice twice', () => {
    const original = toDraftItems([line({})])
    const once = draftsWithPick(original, pickOf(chosen(1)), separateLine)
    expect(total(draftsWithPick(once, pickOf(chosen(1)), separateLine))).toBe(52_000)
    expect(total(draftsWithPick(once, pickOf(chosen(1)), original[0].key))).toBe(52_000)
  })
})

describe('what a material says about the quote', () => {
  it('knows when it is in, was taken out, or was replaced by another choice', () => {
    const inIt = chosen(1, { quoted: quoted(12_000), priceSettled: true })
    expect(stateOf(chosen(1))).toMatchObject({ state: 'open', pick: { target: 12_000 } })
    expect(stateOf(inIt).state).toBe('placed')
    expect(stateOf(chosen(1, { leftQuote: true })).state).toBe('left')
    expect(stateOf(inIt, chosen(2, { priceDelta: 20_000, priceCovered: 12_000 }))).toMatchObject({ state: 'changed', pick: { target: 20_000, replaced: [{ id: 1 }] } })
    expect(stateOf(inIt, chosen(2, { priceDelta: 0, priceCovered: 12_000 }))).toMatchObject({ state: 'changed', pick: { target: 0 } })
    expect(stateOf(inIt, chosen(2, { priceDelta: null })).state).toBe('unpriced')
  })

  it('offers nothing for a settled price, a change order or an undecided item', () => {
    expect(stateOf(chosen(1, { priceSettled: true })).state).toBe('none')
    expect(stateOf(chosen(1, { changeOrderId: 3 })).state).toBe('none')
    expect(stateOf(chosen(1, { status: 'draft' })).state).toBe('none')
    expect(stateOf(chosen(1, { quoted: { ...quoted(12_000), signed: true } }), chosen(2, { priceDelta: 20_000 })).state).toBe('none')
  })

  it('says an item was not sent yet instead of that the client is choosing', () => {
    const [waiting] = materialPlaces([chosen(1, { status: 'draft', unasked: true })], [])
    expect(placeStateText(waiting)).toBe('還沒請業主選')
    const [asked] = materialPlaces([chosen(1, { status: 'draft', unasked: true }), chosen(2, { status: 'draft' })], [])
    expect(placeStateText(asked)).toBe('業主還在選')
  })
})
