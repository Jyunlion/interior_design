import { describe, expect, it } from 'vitest'
import { draftAmount, toDraftItems, toLineItems, type DraftItem } from './items.ts'
import { knownMargin } from './knownMargin.ts'
import { changeOf, costAtSameRate, discountToFit, loweredItems, lostCosts, newTrial, postponedItems, triedDrafts, tryQuote, withCut, withCutCost, withEdit, withTax, type QuoteTrial, type TrialBase } from './quoteTrial.ts'
import { loadLocalTrial, saveLocalTrial } from './quoteTrialDraft.ts'
import { quoteAmounts } from './tax.ts'

function lines(...rows: [trade: string, name: string, quantity: number, price: number, cost?: number, space?: string][]): DraftItem[] {
  return toDraftItems(rows.map(([trade, name, quantity, unitPrice, unitCost = 0, space = '']) => ({ trade, name, unit: '式', quantityMilli: quantity * 1000, unitPrice, unitCost, brandModel: '', note: '', space })))
}

const drafts = lines(['拆除', '全室拆除', 1, 203_333, 150_000], ['木作', '電視牆', 1, 80_001, 50_000, '客廳'], ['木作', '衣櫃', 12, 8_500, 6_000, '主臥'], ['木作', '衣櫃', 10, 8_500, 6_000, '主臥'], ['油漆', '全室油漆', 98, 1_237])
const base: TrialBase = { drafts, discount: 1_334, taxRate: 5, designCredit: 60_000 }
const key = (name: string, space = '', nth = 1, trade = '木作') => [trade, name, space, nth].join('|')

function edited(...edits: [string, Parameters<typeof withEdit>[2]][]): QuoteTrial {
  return edits.reduce((trial, [at, edit]) => withEdit(trial, at, edit), newTrial(500_000))
}

function asQuoted(kept: DraftItem[], discount = base.discount) {
  return quoteAmounts(kept.reduce((sum, item) => sum + draftAmount(item), 0), discount, base.taxRate, base.designCredit)
}

describe('tryQuote', () => {
  it('starts from exactly what the quote says and never touches it', () => {
    const before = JSON.stringify(drafts)
    const result = tryQuote(base, edited([key('電視牆', '客廳'), { how: 'drop' }], [key('衣櫃', '主臥', 2), { how: 'later' }]))
    expect(tryQuote(base, newTrial(0)).after).toEqual(asQuoted(drafts))
    expect(result.before).toEqual(asQuoted(drafts))
    expect(JSON.stringify(drafts)).toBe(before)
  })

  it('totals what the quote will total once it is applied, and the steps add up to the difference', () => {
    let trial = edited(
      [key('電視牆', '客廳'), { how: 'drop' }],
      [key('衣櫃', '主臥', 2), { how: 'later' }],
      [key('全室油漆', '', 1, '油漆'), { ...changeOf(drafts[4]), quantity: '80.5', unitPrice: '1,111' }],
    )
    trial = { ...withCut(trial, '拆除', 7), discount: '3333' }
    const result = tryQuote(base, trial)
    expect(result.after).toEqual(asQuoted(triedDrafts(base, trial), 3_333))
    expect(result.steps.map(({ kind, count }) => [kind, count])).toEqual([['drop', 1], ['later', 1], ['change', 1], ['cut', 1], ['discount', 1]])
    expect(result.steps.reduce((sum, { saved }) => sum + saved, 0)).toBe(result.before.total - result.after.total)
  })

  it('keeps the original while a typed change is not finished', () => {
    const result = tryQuote(base, edited([key('電視牆', '客廳'), { ...changeOf(drafts[1]), quantity: '', unitPrice: '5萬' }]))
    expect(result.after.total).toBe(result.before.total)
    expect(result.problem).toContain('電視牆')
  })

  it('lowers a whole trade like 依工種調價 does, except the lines changed one by one', () => {
    const trial = withCut(edited([key('衣櫃', '主臥', 1), { ...changeOf(drafts[2]), unitPrice: '8000' }]), '木作', 10)
    expect(triedDrafts(base, trial).map(({ unitPrice }) => unitPrice)).toEqual(['203333', '72000', '8000', '7650', '1237'])
  })

  it('will not make an empty quote or a discount larger than what is left', () => {
    const all = drafts.reduce((trial, item) => withEdit(trial, key(item.name, item.space, 1, item.trade), { how: 'drop' }), edited([key('衣櫃', '主臥', 2), { how: 'drop' }]))
    expect(tryQuote(base, all).problem).toBe('至少要留一項')
    expect(tryQuote(base, { ...newTrial(0), discount: '9000000' }).problem).toBe('折讓比留下的項目還多')
  })

  it('finds the same lines again after the quote was reordered, and counts the ones that are gone', () => {
    const trial = edited([key('衣櫃', '主臥', 1), { how: 'drop' }], [key('電視牆', '客廳'), { how: 'later' }])
    const moved = { ...base, drafts: [drafts[2], drafts[0], drafts[4]] }
    const result = tryQuote(moved, trial)
    expect(result.gone).toBe(1)
    expect(result.lines.filter(({ result: left }) => !left).map(({ item }) => item.name)).toEqual(['衣櫃'])
  })

  it('puts the largest trade and item first', () => {
    const { sections } = tryQuote(base, newTrial(0))
    expect(sections.map(({ section }) => section)).toEqual(['木作', '拆除', '油漆'])
    expect(sections[0].lines.map(({ before }) => before)).toEqual([102_000, 85_000, 80_001])
  })
})

describe('discountToFit', () => {
  it.each([500_000, 499_999, 333_333, 512_347])('lands on %i or the closest total below it', (target) => {
    const result = tryQuote(base, newTrial(target))
    const discount = discountToFit(result, target, base.taxRate)
    const fitted = asQuoted(drafts, discount).total
    expect(fitted).toBeLessThanOrEqual(target)
    expect(asQuoted(drafts, discount - 1).total).toBeGreaterThan(target)
  })

  it('leaves a quote that already fits alone', () => {
    expect(discountToFit(tryQuote(base, newTrial(9_000_000)), 9_000_000, 5)).toBe(base.discount)
  })
})

describe('margin', () => {
  it('counts every price and the discount like the quote page, also without a cost', () => {
    const result = tryQuote(base, edited([key('電視牆', '客廳'), { how: 'drop' }], [key('全室油漆', '', 1, '油漆'), { how: 'drop' }]))
    expect([result.margin.before.missingCost, result.margin.after.missingCost]).toEqual([1, 0])
    const { discount, designCredit } = result.after
    expect(result.margin.after.revenue).toBe(203_333 + 102_000 + 85_000 - discount - designCredit)
  })

  it('leaves the lines without a cost out of the known part, together with their share of the discount', () => {
    expect(knownMargin(lines(['木作', '櫃', 1, 30_000, 20_000], ['油漆', '牆', 1, 10_000]), 1_002)).toEqual({ revenue: 30_000 - 752, cost: 20_000, items: 1 })
  })
})

describe('the cost of a line whose price changed', () => {
  const wardrobe = key('衣櫃', '主臥')
  const costAfter = (change: Partial<ReturnType<typeof changeOf>>) => triedDrafts(base, edited([wardrobe, { ...changeOf(drafts[2]), ...change }]))[2].unitCost

  it('is never the old one unless that is what was typed', () => {
    expect(costAfter({ unitPrice: '6800' })).toBe('')
    expect(costAfter({ unitPrice: '6800', cost: 'unknown' })).toBe('')
    expect(costAfter({ unitPrice: '6800', cost: 'same-rate' })).toBe('4800')
    expect(costAfter({ unitPrice: '6800', cost: 'typed', unitCost: '5,100' })).toBe('5,100')
  })

  it('stays when only the quantity or the specification changed, or the price went back', () => {
    expect(costAfter({ quantity: '8', brandModel: '國產板' })).toBe('6000')
    expect(costAfter({ unitPrice: '8,500', cost: 'unknown' })).toBe('6000')
    expect(costAfter({ unitPrice: '8500', cost: 'same-rate' })).toBe('6000')
  })

  it.each([
    [8_500, 6_000, 7_999, 5_646],
    [3, 1, 2, 1],
    [200, 101, 100, 51],
    [1_000, 3, 10, 1],
    [1_000, 1_300, 900, 1_170],
  ])('at the same rate a price of %i with cost %i becomes %i with cost %i, rounded half up and at least NT$ 1', (price, cost, newPrice, newCost) => {
    expect(costAtSameRate(lines(['木作', '櫃', 1, price, cost])[0], newPrice)).toBe(newCost)
  })

  it('cannot be estimated for a line without a cost or a price', () => {
    const paint = key('全室油漆', '', 1, '油漆')
    expect(triedDrafts(base, edited([paint, { ...changeOf(drafts[4]), unitPrice: '900', cost: 'same-rate' }]))[4].unitCost).toBe('')
    expect([costAtSameRate(drafts[4], 900), costAtSameRate(drafts[2], 0), costAtSameRate({ ...drafts[2], unitPrice: '' }, 900)]).toEqual([null, null, null])
  })

  it('counts out of the margin until it is known', () => {
    const trial = edited([wardrobe, { ...changeOf(drafts[2]), unitPrice: '6800' }])
    const { margin, ...result } = tryQuote(base, trial)
    expect([margin.before.missingCost, margin.after.missingCost, margin.after.cost, lostCosts(result)]).toEqual([1, 2, 150_000 + 50_000 + 60_000, 1])
  })

  it('stays when a whole trade is cut, unless the crews come down as well', () => {
    const cut = withCut(edited(), '木作', 10)
    const costs = (trial: QuoteTrial) => triedDrafts(base, trial).slice(1, 4).map(({ unitCost }) => unitCost)
    expect(costs(cut)).toEqual(['50000', '6000', '6000'])
    expect(costs(withCutCost(cut, '木作', 'same-rate'))).toEqual(['44999', '5400', '5400'])
    expect(costs(withCutCost(cut, '木作', 'unknown'))).toEqual(['', '', ''])
    expect(costs(withCutCost(withCutCost(cut, '木作', 'unknown'), '木作', null))).toEqual(['50000', '6000', '6000'])
  })
})

describe('a price lowered for this client', () => {
  const wardrobe = key('衣櫃', '主臥')
  const sent = (trial: QuoteTrial, from = base) => toLineItems(triedDrafts(from, trial)).items.map(({ unitPrice, usualPrice, usualCost }) => [unitPrice, usualPrice, usualCost])

  it('remembers the usual one for a whole trade and for one line', () => {
    const trial = withCut(edited([wardrobe, { ...changeOf(drafts[2]), unitPrice: '8000' }]), '木作', 10)
    expect(sent(trial)).toEqual([[203_333, undefined, undefined], [72_000, 80_001, undefined], [8_000, 8_500, undefined], [7_650, 8_500, undefined], [1_237, undefined, undefined]])
    expect(loweredItems(tryQuote(base, trial))).toBe(3)
  })

  it('keeps the first usual price when it is lowered again, and drops it when it goes back', () => {
    const once = { ...base, drafts: triedDrafts(base, withCut(edited(), '木作', 10)) }
    expect(sent(withCut(edited(), '木作', 10), once)[2]).toEqual([6_890, 8_500, undefined])
    expect(sent(edited([wardrobe, { ...changeOf(once.drafts[2]), unitPrice: '8500' }]), once)[2]).toEqual([8_500, undefined, undefined])
  })

  it('is an ordinary price for another specification or only another quantity', () => {
    expect(sent(edited([wardrobe, { ...changeOf(drafts[2]), unitPrice: '6000', brandModel: '國產板' }]))[2]).toEqual([6_000, undefined, undefined])
    expect(sent(edited([wardrobe, { ...changeOf(drafts[2]), quantity: '6' }]))[2]).toEqual([8_500, undefined, undefined])
  })

  it('marks a cost that was only guessed', () => {
    expect(sent(withCutCost(withCut(edited(), '木作', 10), '木作', 'same-rate'))[2]).toEqual([7_650, 8_500, 6_000])
    expect(sent(edited([wardrobe, { ...changeOf(drafts[2]), unitPrice: '8000', cost: 'same-rate' }]))[2]).toEqual([8_000, 8_500, 6_000])
    expect(sent(edited([wardrobe, { ...changeOf(drafts[2]), unitPrice: '8000', cost: 'typed', unitCost: '5500' }]))[2]).toEqual([8_000, 8_500, undefined])
  })
})

describe('postponedItems', () => {
  it('keeps the original price and says how many of the same line stay in the quote', () => {
    const trial = withCut(edited([key('衣櫃', '主臥', 2), { how: 'later' }], [key('電視牆', '客廳'), { how: 'drop' }]), '木作', 10)
    const [kept, ...others] = postponedItems(tryQuote(base, trial), trial)
    expect(others).toEqual([])
    expect(kept).toMatchObject({ key: `${trial.id}-1`, left: 1, item: { name: '衣櫃', quantityMilli: 10_000, unitPrice: 8_500, unitCost: 6_000, space: '主臥' } })
  })
})

describe('the trial on this phone', () => {
  it('comes back as it was, and is dropped when it cannot be read', () => {
    const trial = { ...withCut(edited([key('電視牆', '客廳'), { how: 'drop' }]), '木作', 5), discount: '3000' }
    saveLocalTrial(7, trial)
    expect(loadLocalTrial(7)).toEqual(trial)
    localStorage.setItem('quoteTrial:7', JSON.stringify({ ...trial, cuts: { 木作: 'x' } }))
    expect(loadLocalTrial(7)).toBeNull()
    const costed = withCutCost(edited([key('電視牆', '客廳'), { ...changeOf(drafts[1]), cost: 'same-rate' }]), '木作', 'unknown')
    saveLocalTrial(7, costed)
    expect(loadLocalTrial(7)).toEqual(costed)
  })
})

it('withTax rounds like the quote', () => {
  expect([withTax(10, 5), withTax(9, 5), withTax(50_000, 5), withTax(50_000, 0)]).toEqual([11, 9, 52_500, 50_000])
})
