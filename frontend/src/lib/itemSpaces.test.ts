import { describe, expect, it } from 'vitest'
import { lineAmount } from './format.ts'
import { groupItemsBySpace, itemSpaceChoices, measuredSpace, placedName, unassignedSpace, usesSpaces } from './itemSpaces.ts'
import { groupByTrade } from './items.ts'

const line = (trade: string, name: string, space: string | undefined, quantityMilli: number, unitPrice: number) => ({ trade, name, space, amount: lineAmount(quantityMilli, unitPrice) })

const quote = [
  line('保護', '地面保護', undefined, 25500, 333),
  line('油漆', '乳膠漆', '客廳', 14500, 1200),
  line('油漆', '乳膠漆', '主臥', 12700, 1200),
  line('木作', '平釘天花板', '主臥', 4600, 3850),
  line('水電', '插座', '主 臥', 3000, 650),
  line('清潔', '細清', '', 1000, 9000),
]

const subtotals = (groups: { subtotal: number }[]) => groups.map((group) => group.subtotal)
const sum = (amounts: number[]) => amounts.reduce((total, amount) => total + amount, 0)

describe('groupItemsBySpace', () => {
  it('adds up by hand and matches the trade subtotals to the dollar', () => {
    const bySpace = groupItemsBySpace(quote)
    expect(bySpace.map((group) => [group.space, group.subtotal])).toEqual([
      ['客廳', 17400],
      ['主臥', 34900],
      [unassignedSpace, 17492],
    ])
    expect(subtotals(groupByTrade(quote))).toEqual([8492, 32640, 17710, 1950, 9000])
    expect(sum(subtotals(bySpace))).toBe(69792)
    expect(sum(subtotals(groupByTrade(quote)))).toBe(69792)
  })

  it('keeps deductions in the room they belong to', () => {
    const groups = groupItemsBySpace([line('油漆', '乳膠漆', '主臥', -12700, 1200), line('木作', '書櫃', '書房', 1000, 30000)])
    expect(groups.map((group) => [group.space, group.subtotal])).toEqual([
      ['主臥', -15240],
      ['書房', 30000],
    ])
  })
})

describe('usesSpaces', () => {
  it('needs one item with a room', () => {
    expect(usesSpaces([{ space: '' }, {}])).toBe(false)
    expect(usesSpaces([{}, { space: '主臥' }])).toBe(true)
  })
})

describe('itemSpaceChoices', () => {
  it('lists the rooms used in this quote first, once each, without the whole home', () => {
    expect(itemSpaceChoices(['書房', undefined, '主臥', ''], ['客廳', '主臥', '全室', ' 主臥 '])).toEqual(['書房', '主臥', '客廳'])
  })
})

describe('measuredSpace', () => {
  it('takes the measured room, and clears another measured room when several are added up', () => {
    const rooms = ['客廳', '主臥', '次臥']
    expect(measuredSpace('客廳', ['主臥'], rooms)).toBe('主臥')
    expect(measuredSpace('客廳', ['主臥', '次臥'], rooms)).toBe('')
    expect(measuredSpace('臥室區', ['主臥', '次臥'], rooms)).toBe('臥室區')
  })
})

describe('placedName', () => {
  it('puts the room before the item only when there is one', () => {
    expect(placedName({ space: '主臥', name: '乳膠漆' })).toBe('主臥・乳膠漆')
    expect(placedName({ name: '乳膠漆' })).toBe('乳膠漆')
  })
})
