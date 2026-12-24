import { describe, expect, it } from 'vitest'
import type { CrewPriceAnswer, CrewPricedLine, CrewPriceLine, CrewPriceQuote, CrewPriceRequest } from '../api/types.ts'
import { appliedText, applyCrewPrice, askableLines, askableTrades, changedQuantities, chooseElevator, draftsOfLines, rankQuotes } from './crewPrices.ts'
import type { DraftItem } from './items.ts'

function draft(key: string, fields: Partial<DraftItem> = {}): DraftItem {
  return { key, trade: '水電', name: key, unit: '個', quantity: '10', unitPrice: '1000', brandModel: '', note: '', deduction: false, ...fields }
}

function line(id: number, name: string, fields: Partial<CrewPriceLine> = {}): CrewPriceLine {
  return { id, name, spec: '', space: '', unit: '個', quantityMilli: 10_000, askedUnit: '個', askedQuantityMilli: 10_000, ...fields }
}

function priced(lineId: number, state: CrewPricedLine['state'], unitPrice = 0): CrewPricedLine {
  return { lineId, state, unitPrice, amount: unitPrice * 10, pricedUnit: '個', pricedQuantityMilli: 10_000, quantityChanged: false }
}

function quote(id: number, total: number, fields: { unpriced?: number; outdated?: boolean; lines?: CrewPricedLine[]; answer?: Partial<CrewPriceAnswer> } = {}): CrewPriceQuote {
  return {
    id, crewContactId: id, crewName: `師傅${id}`, shareToken: `t${id}`, sentAt: null, openedAt: null, submittedAt: '2026-12-20T00:00:00Z', revision: 1, unseen: false, used: false, changedAfterUse: false, usedTotal: 0,
    answer: { mode: 'unit', lines: [], lumpSum: 0, withMaterials: true, validUntil: '', remark: '', ...fields.answer },
    result: { total, unpriced: fields.unpriced ?? 0, outdated: fields.outdated ?? false, lines: fields.lines ?? [] },
  }
}

function request(lines: CrewPriceLine[]): CrewPriceRequest {
  return { id: 1, trade: '水電工程', location: '', note: '', lines, quotes: [], createdAt: '2026-12-20T00:00:00Z' }
}

describe('asking crews', () => {
  it('offers each trade once and leaves out deductions and lines without a quantity', () => {
    const drafts = [draft('插座'), draft('配管', { trade: '水電工程', quantity: '' }), draft('退燈', { deduction: true }), draft('天花', { trade: '木作' }), draft('', { trade: '泥作' })]
    expect(askableTrades(drafts)).toEqual(['水電', '木作'])
    const lines = askableLines(drafts, '水電')
    expect(lines.ready.map((item) => item.key)).toEqual(['插座'])
    expect(lines.withoutQuantity).toBe(1)
  })

  it('toggles the elevator in the location', () => {
    expect(chooseElevator('台北市・5樓', '沒電梯')).toBe('台北市・5樓・沒電梯')
    expect(chooseElevator('台北市・5樓・沒電梯', '有電梯')).toBe('台北市・5樓・有電梯')
    expect(chooseElevator('台北市・有電梯', '有電梯')).toBe('台北市')
  })
})

describe('matching asked lines to the draft', () => {
  it('pairs by space and name, then by a name that appears once', () => {
    const drafts = [draft('a', { name: '插座', space: '客廳' }), draft('b', { name: '插座', space: '主臥' }), draft('c', { name: '配管', space: '全戶' })]
    const matched = draftsOfLines(request([line(1, '插座', { space: '主臥' }), line(2, '插座', { space: '客廳' }), line(3, '配管'), line(4, '改掉的')]), drafts)
    expect([...matched].map(([id, item]) => [id, item.key])).toEqual([[1, 'b'], [2, 'a'], [3, 'c']])
  })

  it('does not guess between lines with the same name', () => {
    const drafts = [draft('a', { name: '插座', space: '客廳' }), draft('b', { name: '插座', space: '主臥' })]
    expect(draftsOfLines(request([line(1, '插座')]), drafts).size).toBe(0)
  })

  it('lists changed quantities and units', () => {
    const drafts = [draft('插座', { quantity: '14' }), draft('配管', { unit: '米' }), draft('燈')]
    expect(changedQuantities(request([line(1, '插座'), line(2, '配管'), line(3, '燈')]), drafts)).toEqual([
      { id: 1, unit: '個', quantityMilli: 14_000, selectionId: null },
      { id: 2, unit: '米', quantityMilli: 10_000, selectionId: null },
    ])
  })
})

describe('comparing crews', () => {
  it('puts an incomplete total after complete ones and never calls it the lowest', () => {
    const ranked = rankQuotes([quote(1, 500, { unpriced: 2 }), quote(2, 9000), quote(3, 8000)], '2026-12-23')
    expect(ranked.quotes.map((entry) => [entry.quote.id, entry.lowest])).toEqual([[3, true], [2, false], [1, false]])
  })

  it('names no lowest when only one is complete, expired, outdated or on another basis', () => {
    const lowestOf = (...quotes: CrewPriceQuote[]) => rankQuotes(quotes, '2026-12-23').quotes.filter((entry) => entry.lowest)
    expect(lowestOf(quote(1, 100), quote(2, 90, { unpriced: 1 }))).toEqual([])
    expect(lowestOf(quote(1, 100), quote(2, 90, { answer: { validUntil: '2026-12-22' } }))).toEqual([])
    expect(lowestOf(quote(1, 100), quote(2, 90, { outdated: true }))).toEqual([])
    expect(lowestOf(quote(1, 100), quote(2, 90, { answer: { withMaterials: false } }))).toEqual([])
    expect(rankQuotes([quote(1, 100), quote(2, 90, { answer: { withMaterials: false } })], '2026-12-23').mixedMaterials).toBe(true)
  })
})

describe('using a crew price', () => {
  it('writes only the cost of priced lines and names the rest', () => {
    const drafts = [draft('插座', { unitCost: '10' }), draft('配管', { unitCost: '20' }), draft('燈', { unit: '盞' }), draft('天花', { trade: '木作' })]
    const answered = quote(1, 4500, { lines: [priced(1, 'priced', 450), priced(2, 'missing'), priced(3, 'priced', 80)] })
    const applied = applyCrewPrice(drafts, request([line(1, '插座'), line(2, '配管'), line(3, '燈')]), answered)
    expect(applied.drafts.map((item) => [item.unitCost, item.unitPrice])).toEqual([['450', '1000'], ['20', '1000'], [undefined, '1000'], [undefined, '1000']])
    expect(applied).toMatchObject({ count: 1, total: 4500, skipped: ['配管', '燈'] })
    expect(appliedText('阿明', answered, applied)).toContain('沒有帶入：配管、燈。')
  })

  it('spreads a lump sum by client amount, or evenly while a line has no price', () => {
    const lines = [priced(1, 'lump'), priced(2, 'lump')]
    const lump = quote(1, 10_000, { lines, answer: { mode: 'lump', lumpSum: 10_000 } })
    const asked = request([line(1, '插座'), line(2, '配管')])
    expect(applyCrewPrice([draft('插座', { unitPrice: '3000' }), draft('配管')], asked, lump).drafts.map((item) => item.unitCost)).toEqual(['750', '250'])
    expect(applyCrewPrice([draft('插座', { unitPrice: '' }), draft('配管')], asked, lump).drafts.map((item) => item.unitCost)).toEqual(['500', '500'])
    const uneven = applyCrewPrice([draft('插座', { quantity: '3' }), draft('配管', { quantity: '7' })], asked, lump)
    expect(uneven.total).toBe(10_000)
    const rounded = applyCrewPrice([draft('插座', { quantity: '3', unitPrice: '1' }), draft('配管', { quantity: '3', unitPrice: '1' })], asked, lump)
    expect(rounded.total).toBe(10_002)
    expect(appliedText('阿明', lump, rounded)).toContain('四捨五入後成本合計 NT$ 10,002')
  })
})
