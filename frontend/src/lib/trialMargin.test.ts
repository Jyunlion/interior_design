import { describe, expect, it } from 'vitest'
import { blankItem, type DraftItem } from './items.ts'
import { quoteMargin } from './knownMargin.ts'
import { lineMarginText, profitMove, profitMoveText, trialMargin } from './trialMargin.ts'

const line = (unitPrice: number, unitCost = 0, quantity = 10, brandModel = ''): DraftItem => ({ ...blankItem('木作'), name: '衣櫃', unit: '尺', quantity: String(quantity), unitPrice: String(unitPrice), unitCost: unitCost > 0 ? String(unitCost) : '', brandModel })

describe('what a line earns after a change', () => {
  it.each([
    ['less, and what is left', line(9_000, 4_080), line(7_360, 4_080), '這項毛利 NT$ 49,200，調了之後少賺 NT$ 16,400，剩 NT$ 32,800'],
    ['a loss only when it really is one', line(9_000, 8_000), line(7_000, 8_000), '這項毛利 NT$ 10,000，調了之後會賠 NT$ 10,000'],
    ['more', line(9_000, 8_000), line(9_000, 7_000), '這項毛利 NT$ 10,000，調了之後多賺 NT$ 10,000，共 NT$ 20,000'],
    ['a smaller loss', line(7_000, 8_000), line(7_000, 7_500), '這項原本賠 NT$ 10,000，調了之後少賠 NT$ 5,000，還賠 NT$ 5,000'],
    ['a larger loss', line(7_000, 8_000), line(6_000, 8_000), '這項原本賠 NT$ 10,000，調了之後多賠 NT$ 10,000，共賠 NT$ 20,000'],
    ['no loss any more', line(7_000, 8_000), line(7_000, 6_000), '這項原本賠 NT$ 10,000，調了之後就不賠了，賺 NT$ 10,000'],
    ['gone', line(9_000, 4_080), null, '這項毛利 NT$ 49,200，拿掉就少賺 NT$ 49,200'],
    ['a loss that is gone', line(7_000, 8_000), null, '這項原本賠 NT$ 10,000，拿掉就不賠了'],
    ['nothing changed', line(9_000, 4_080), line(9_000, 4_080), '這項毛利 NT$ 49,200'],
    ['a new cost that is not known yet', line(9_000, 4_080), line(7_360), '這項毛利 NT$ 49,200。新成本還不知道，成本沒變的話少賺 NT$ 16,400，剩 NT$ 32,800'],
    ['a lower price without any cost', line(9_000), line(8_000), '這項沒填成本，成本沒變的話少賺 NT$ 10,000'],
    ['fewer without any cost', line(9_000), line(9_000, 0, 8), '這項沒填成本，調了之後最多少賺 NT$ 18,000'],
    ['more without any cost', line(9_000), line(9_000, 0, 12), '這項沒填成本，算不出毛利'],
    ['gone without any cost', line(9_000), null, '這項沒填成本，拿掉最多少賺 NT$ 90,000'],
    ['a cost filled in now', line(9_000), line(9_000, 8_000), '調了之後毛利 NT$ 10,000'],
  ])('says %s', (_, item, result, text) => {
    expect(lineMarginText({ item, result })).toBe(text)
  })
})

describe('the margin of the whole trial', () => {
  const known = { item: line(10_000, 7_000), result: line(10_000, 7_000) }

  it('is what the quote page says for the same content', () => {
    const lines = [known, { item: line(10_000), result: line(8_000) }]
    const { after, before } = trialMargin(lines, 0, 5_000)
    expect(after).toEqual(quoteMargin(lines.map(({ result }) => result), 5_000))
    expect([before.margin, after.margin]).toEqual([
      { amount: 130_000, percent: 65, atMost: true },
      { amount: 105_000, percent: 60, atMost: true },
    ])
  })

  it('does not rise when a line without a cost gets cheaper or goes', () => {
    const unknown = line(10_000)
    for (const result of [line(8_000), line(8_000, 0, 10, '國產板'), null]) {
      const { before, after, move } = trialMargin([known, { item: unknown, result }], 0, 0)
      expect(after.margin?.percent).toBeLessThan(before.margin?.percent ?? 0)
      expect(move.amount).toBe(result ? -20_000 : -100_000)
    }
  })

  it('keeps to the old cost for a line whose new cost is not known yet', () => {
    const { before, after, assumed, costsAwaited, move } = trialMargin([known, { item: line(10_000, 8_000), result: line(8_500) }], 0, 0)
    expect([before.margin?.percent, after.margin?.percent, assumed.margin?.percent, costsAwaited]).toEqual([25, 62.2, 18.9, 1])
    expect([profitMoveText(move), move.assumesCost]).toEqual(['少賺 NT$ 15,000', true])
  })

  it('counts the discount as less earned and adds nothing up when a part cannot be known', () => {
    expect(profitMoveText(trialMargin([known], 1_000, 4_000).move)).toBe('少賺 NT$ 3,000')
    expect(profitMoveText(trialMargin([known, { item: line(10_000), result: line(10_000, 0, 12) }], 0, 0).move)).toBe('')
    expect(profitMove(known).amount).toBe(0)
  })
})
