import { describe, expect, it } from 'vitest'
import { ownPurchaseText, pickedTotalText, priceDeltaText, readPriceForm, swapPriceText, toPriceForm } from './selectionPrice.ts'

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

  it('compares a swap with the original instead of the quote', () => {
    const against = (delta: number | null) => plain(swapPriceText({ priceDelta: 12000 }, { priceDelta: delta }))
    expect([15000, 12000, 0, null].map(against)).toEqual(['比原本加 NT$ 3,000', '和原本同價', '比原本減 NT$ 12,000', ''])
    expect(plain(pickedTotalText([{ priceDelta: -3000 }], 0, true))).toBe('您選的和原本相比，合計減 NT$ 3,000')
  })

  it('sums the picks in words', () => {
    expect(plain(pickedTotalText([{ priceDelta: 12000 }, { priceDelta: -3000 }], 0))).toBe('您選的和報價相比，合計加 NT$ 9,000')
    expect(plain(pickedTotalText([{ priceDelta: -3000 }], 5))).toBe('您選的和報價相比，合計減 NT$ 3,000（未含 5% 營業稅）')
    expect(pickedTotalText([{ priceDelta: 500 }, { priceDelta: -500 }], 0)).toBe('您選的加減相抵，和報價金額相同')
    expect(pickedTotalText([{ priceDelta: 0 }], 0)).toBe('您選的都已含在報價，不加價')
  })

  it('names what the client buys themselves as an estimate, never as an extra on the quote', () => {
    expect(ownPurchaseText({ priceDelta: 12000 }, '您')).toBe('')
    expect(plain(ownPurchaseText({ priceDelta: 12000, clientBuys: true }, '您'))).toBe('約 NT$ 12,000，您自己買')
    expect([0, null, -500].map((priceDelta) => ownPurchaseText({ priceDelta, clientBuys: true }, '業主'))).toEqual(['業主自己買', '業主自己買', '業主自己買'])
  })
})
