import { describe, expect, it } from 'vitest'
import type { CatalogItem } from '../api/types.ts'
import { draftAmount, duplicateItem, toDraftItems, toLineItems, type DraftItem } from './items.ts'
import { applyChanges, applyPlans, changeOrderFor, changesSince, keepQuoted, missingFrom, planFor, planProblem, planSummary, withoutCatalog, type ListCount, type QuoteChange, type QuotePlan, type QuoteSetting } from './listQuote.ts'
import { catalogOptions, changeText, countText, outletQuote, spacesText } from './outletQuote.ts'
import { countOutlets } from './outlets.ts'

const outletChanges = (items: DraftItem[], listed: ListCount[]) => changesSince(outletQuote, items, listed)
const applyOutletChanges = (items: DraftItem[], changes: QuoteChange[]) => applyChanges(outletQuote, items, changes)
const keepQuotedQuantities = (items: DraftItem[], changes: QuoteChange[]) => keepQuoted(outletQuote, items, changes)
const missingOutlets = (items: DraftItem[], listed: ListCount[]) => missingFrom(outletQuote, items, listed)
const planOutlet = (count: ListCount, setting: QuoteSetting, catalog: CatalogItem[], items: DraftItem[]) => planFor(outletQuote, count, setting, catalog, items)
const applyOutletPlans = (items: DraftItem[], plans: QuotePlan[]) => applyPlans(outletQuote, items, plans)
const outletChangeOrder = (changes: QuoteChange[], missing: ListCount[]) => changeOrderFor(outletQuote, changes, missing)

let nextId = 0
const catalogItem = (name: string, unitPrice: number, change: Partial<CatalogItem> = {}): CatalogItem => {
  nextId += 1
  return { id: nextId, trade: '水電', name, unit: '處', unitPrice, brandModel: '', unitCost: 0, useCount: 0, ...change }
}

const outlets = [
  { space: '客廳', kind: '雙插', quantity: 5 },
  { space: '廚房', kind: '專用迴路', quantity: 2 },
  { space: '主臥', kind: '雙插', quantity: 4 },
  { space: '客廳', kind: '雙插', quantity: 3 },
  { space: '陽台', kind: '專用迴路', quantity: 1 },
  { space: '陽台', kind: '業主想加', quantity: 1 },
]
const counts = countOutlets(outlets)
const [doubles, circuits] = counts

const quoteLine = (change: Partial<DraftItem> = {}): DraftItem => ({ key: 'q1', trade: '水電', name: '雙插', unit: '處', quantity: '10', unitPrice: '850', brandModel: '', note: '', deduction: false, ...change })

function plansFor(items: DraftItem[], catalog: CatalogItem[], settings: Record<string, QuoteSetting> = {}) {
  return counts.map((count) => planOutlet(count, settings[count.kind] ?? {}, catalog, items)).filter((plan) => plan.picked)
}

describe('countOutlets', () => {
  it('adds up each kind across spaces and leaves out what the client asked for but nobody specified', () => {
    expect(counts.map(countText)).toEqual(['雙插 12 處', '專用迴路 3 迴'])
    expect(spacesText(doubles)).toBe('客廳 8、主臥 4')
  })
})

describe('catalogOptions', () => {
  it('prefers the same name, then priced counted work, and never moving, removing or lump sums', () => {
    const catalog = [catalogItem('雙插座移位', 600), catalogItem('雙插配管', 9000, { unit: '式' }), catalogItem('新增雙孔插座', 950, { useCount: 2 }), catalogItem('雙插', 900), catalogItem('雙插座', 0, { useCount: 9 }), catalogItem('USB 雙插', 1500), catalogItem('雙插', 700, { trade: '油漆' })]
    expect(catalogOptions('雙插', catalog).map(({ name }) => name)).toEqual(['雙插', '新增雙孔插座', '雙插座'])
    expect(catalogOptions('USB插座', catalog).map(({ name }) => name)).toEqual(['USB 雙插'])
    expect(catalogOptions('地插', [catalogItem('彈跳地插', 2500)])).toHaveLength(1)
  })
})

describe('adding outlets to a quote', () => {
  const catalog = [catalogItem('雙插', 900), catalogItem('專用迴路配線', 3500, { unit: '迴', brandModel: '太平洋 5.5', unitCost: 2000 })]

  it('turns the totals into priced lines: 12 × 900 + 3 × 3,500 = 21,300', () => {
    const plans = plansFor([], catalog)
    expect(plans.map(({ amount }) => amount)).toEqual([10_800, 10_500])
    expect(planSummary(plans)).toBe('加入 2 項')
    const items = applyOutletPlans([], plans)
    expect(items.reduce((sum, item) => sum + draftAmount(item), 0)).toBe(21_300)
    expect(toLineItems(items).items).toEqual([
      { trade: '水電', name: '雙插', unit: '處', quantityMilli: 12_000, unitPrice: 900, brandModel: '', note: '', outletKind: '雙插', outletCount: 12, listDetail: '客廳 8 處、主臥 4 處' },
      { trade: '水電', name: '專用迴路配線', unit: '迴', quantityMilli: 3000, unitPrice: 3500, brandModel: '太平洋 5.5', note: '', unitCost: 2000, outletKind: '專用迴路', outletCount: 3, listDetail: '廚房 2 迴、陽台 1 迴' },
    ])
  })

  it('keeps edited numbers and only the picked lines', () => {
    const items = applyOutletPlans([], plansFor([], catalog, { 雙插: { quantity: '13', price: '1,000' }, 專用迴路: { picked: false } }))
    expect(items).toHaveLength(1)
    expect(draftAmount(items[0])).toBe(13_000)
    expect(items[0].outlet).toEqual({ kind: '雙插', count: 12, detail: '客廳 8 處、主臥 4 處' })
  })

  it('leaves the price open when the library has nothing or is not wanted', () => {
    expect(applyOutletPlans([], plansFor([], [])).map(({ name, unit, unitPrice }) => [name, unit, unitPrice])).toEqual([
      ['雙插', '處', ''],
      ['專用迴路', '迴', ''],
    ])
    expect(planOutlet(circuits, { optionId: withoutCatalog }, catalog, [])).toMatchObject({ option: null, price: '', amount: 0 })
  })

  it('refuses a zero quantity or an unreadable price', () => {
    expect(planProblem(planOutlet(doubles, { quantity: '0' }, catalog, []))).toContain('數量要大於 0')
    expect(planProblem(planOutlet(doubles, { price: '九百多' }, catalog, []))).toContain('單價要是整數元')
    expect(planProblem(planOutlet(doubles, { price: '' }, catalog, []))).toBe('')
  })

  it('adds no second line when repeated', () => {
    const once = applyOutletPlans([], plansFor([], catalog))
    expect(applyOutletPlans(once, plansFor(once, catalog))).toEqual(once)
  })

  it('takes over a line typed by hand and keeps its price: 12 × 850 = 10,200', () => {
    const [plan] = plansFor([quoteLine()], catalog)
    expect(plan).toMatchObject({ reuse: true, amount: 10_200 })
    const items = applyOutletPlans([quoteLine()], [plan])
    expect(items).toEqual([quoteLine({ quantity: '12', outlet: { kind: '雙插', count: 12, detail: '客廳 8 處、主臥 4 處' } })])
    expect(applyOutletPlans([quoteLine()], plansFor([quoteLine()], catalog, { 雙插: { reuse: false }, 專用迴路: { picked: false } }))).toHaveLength(2)
  })

  it('leaves the choice to the designer when several lines or another unit already have the name', () => {
    expect(planOutlet(doubles, {}, catalog, [quoteLine(), quoteLine({ key: 'q2' })])).toMatchObject({ picked: false, reuse: false })
    expect(planOutlet(doubles, {}, catalog, [quoteLine({ unit: '式' })])).toMatchObject({ picked: false, reuse: false })
    expect(planOutlet(doubles, {}, catalog, [quoteLine({ deduction: true })])).toMatchObject({ picked: true, existing: [] })
  })
})

describe('outlets changed after they were added', () => {
  const linked = quoteLine({ quantity: '12', outlet: { kind: '雙插', count: 12 } })
  const circuit = quoteLine({ key: 'q2', name: '專用迴路', unit: '迴', quantity: '3', unitPrice: '3500', outlet: { kind: '專用迴路', count: 3 } })
  const grown = countOutlets([{ space: '客廳', kind: '雙插', quantity: 14 }, { space: '客廳', kind: '網路', quantity: 2 }])

  it('stays quiet while the list is the same, even with spares added by hand', () => {
    expect(outletChanges([{ ...linked, quantity: '13' }, circuit], counts)).toEqual([])
    expect(outletChanges([quoteLine()], grown)).toEqual([])
    expect(outletChanges([{ ...linked, quantity: '14' }], grown)).toEqual([])
  })

  it('names the old and new quantity, and updates: 14 × 850 = 11,900', () => {
    const items = [{ ...linked, quantity: '13' }, circuit]
    const changes = outletChanges(items, grown)
    expect(changes.map(changeText)).toEqual(['雙插：原本 12 處（報價寫 13 處），現在 14 處', '專用迴路：原本 3 迴，現在表上沒有了'])
    const updated = applyOutletChanges(items, changes)
    expect(updated).toHaveLength(1)
    expect(draftAmount(updated[0])).toBe(11_900)
    expect(outletChanges(updated, grown)).toEqual([])
    expect(missingOutlets(updated, grown).map(countText)).toEqual(['網路 2 處'])
  })

  it('keeps the quoted quantity on request until the list changes again', () => {
    const kept = keepQuotedQuantities([linked, circuit], outletChanges([linked, circuit], grown))
    expect(kept.map(({ quantity }) => quantity)).toEqual(['12', '3'])
    expect(outletChanges(kept, grown)).toEqual([])
    expect(outletChanges(kept, countOutlets([{ space: '客廳', kind: '雙插', quantity: 15 }])).map(({ before, now }) => [before, now])).toEqual([[14, 15]])
  })

  it('keeps the split the kept quantity was priced from, and offers a new split of the same quantity', () => {
    const line = quoteLine({ quantity: '12', outlet: { kind: '雙插', count: 12, detail: '客廳 8 處、主臥 4 處' } })
    const [kept] = keepQuotedQuantities([line], outletChanges([line], grown))
    expect(kept.outlet).toEqual({ kind: '雙插', count: 14, detail: '客廳 8 處、主臥 4 處' })
    expect(outletChanges([kept], grown)).toEqual([])
    const moved = countOutlets([{ space: '客廳', kind: '雙插', quantity: 6 }, { space: '主臥', kind: '雙插', quantity: 6 }])
    const [change] = outletChanges([line], moved)
    expect(change).toMatchObject({ detailOnly: true, before: 12, now: 12, next: '12' })
    const [updated] = applyOutletChanges([line], [change])
    expect(updated).toMatchObject({ quantity: '12', outlet: { count: 12, detail: '客廳 6 處、主臥 6 處' } })
    expect(outletChanges([updated], moved)).toEqual([])
  })

  it('writes a change order draft from the difference', () => {
    expect(outletChangeOrder(outletChanges([linked], grown), missingOutlets([linked], grown))).toEqual({ title: '開關插座數量調整', reason: '開關插座表有調整：雙插 12 處改成 14 處、加 網路 2 處' })
  })

  it('survives saving, and a duplicated line is not counted twice', () => {
    expect(toDraftItems(toLineItems([linked]).items)[0].outlet).toEqual({ kind: '雙插', count: 12 })
    expect(duplicateItem(linked).outlet).toBeUndefined()
  })
})
