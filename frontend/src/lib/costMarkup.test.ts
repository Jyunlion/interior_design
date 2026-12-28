import { describe, expect, it } from 'vitest'
import type { DraftItem } from './items.ts'
import { firstPicked, marginOfMarkup, markedUpPrice, markUpDrafts, markupLines, parseMarkup } from './costMarkup.ts'

const item = (key: string, unitCost: string, unitPrice: string): DraftItem => ({ key, trade: '水電', name: key, unit: '式', quantity: '1', unitPrice, unitCost, brandModel: '', note: '', deduction: false })

describe('selling price from cost', () => {
  it('rounds up to whole dollars, to ten dollars from 1,000', () => {
    expect([markedUpPrice(350, 25), markedUpPrice(999, 1), markedUpPrice(1001, 20), markedUpPrice(1000, 20), markedUpPrice(1, 1)]).toEqual([438, 1010, 1210, 1200, 2])
    expect(marginOfMarkup(25)).toBe(20)
  })

  it('takes whole percents from 1 to 300', () => {
    expect(['20', '＋20', '20%', '300'].map((text) => parseMarkup(text).percent)).toEqual([20, 20, 20, 300])
    expect(parseMarkup(' ')).toEqual({ percent: null, problem: '' })
    for (const wrong of ['0', '-5', '301', '12.5', '兩成']) {
      expect(parseMarkup(wrong)).toEqual({ percent: null, problem: expect.stringContaining('整數') })
    }
  })

  it('lists items with a cost, picks the ones without a price first and leaves the rest alone', () => {
    const drafts = [item('a', '3,000', ''), item('b', '500', '900'), item('c', '', ''), { ...item('d', '700', ''), deduction: true }]
    const lines = markupLines(drafts)
    expect(lines.map(({ key }) => key)).toEqual(['a', 'b'])
    expect(firstPicked(lines)).toEqual(['a'])
    expect(firstPicked(markupLines([drafts[1]]))).toEqual(['b'])
    const { drafts: priced, count } = markUpDrafts(drafts, ['a', 'c', 'd'], 20)
    expect(count).toBe(1)
    expect(priced.map(({ unitPrice }) => unitPrice)).toEqual(['3600', '900', '', ''])
    expect(priced[1]).toBe(drafts[1])
    expect(markUpDrafts(priced, ['a'], 20).count).toBe(0)
  })
})
