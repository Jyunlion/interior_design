import { describe, expect, it } from 'vitest'
import { pickedTotalText, priceDeltaText, readPriceForm, toPriceForm } from './selectionPrice.ts'

const plain = (text: string) => text.replaceAll('\u00a0', ' ')

describe('selection price difference', () => {
  it('names included, extra, deducted and unstated prices', () => {
    expect([0, 12000, -3000, null, undefined].map((delta) => plain(priceDeltaText(delta)))).toEqual(['已含在報價', '加 NT$ 12,000', '減 NT$ 3,000', '', ''])
  })

  it('reads back what it filled into the form', () => {
    for (const delta of [0, 12000, -3000, null]) {
      expect(readPriceForm(toPriceForm(delta))).toEqual({ delta })
    }
  })

  it('refuses an extra or deduction without a positive whole amount', () => {
    for (const amount of ['', '0', '-5', '1.5', 'abc']) {
      expect(readPriceForm({ choice: 'extra', amount })).toHaveProperty('error')
    }
  })

  it('sums the picks in words', () => {
    expect(plain(pickedTotalText([{ priceDelta: 12000 }, { priceDelta: -3000 }], 0))).toBe('您選的和報價相比，合計加 NT$ 9,000')
    expect(plain(pickedTotalText([{ priceDelta: -3000 }], 5))).toBe('您選的和報價相比，合計減 NT$ 3,000（未含 5% 營業稅）')
    expect(pickedTotalText([{ priceDelta: 500 }, { priceDelta: -500 }], 0)).toBe('您選的加減相抵，和報價金額相同')
    expect(pickedTotalText([{ priceDelta: 0 }], 0)).toBe('您選的都已含在報價，不加價')
  })
})
