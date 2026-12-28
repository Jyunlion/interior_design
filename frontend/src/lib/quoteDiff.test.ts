import { describe, expect, it } from 'vitest'
import type { QuoteDiffItem, QuoteVersionDiff } from '../api/types.ts'
import { quoteDiffSummary, signedMoney, wordingPieces } from './quoteDiff.ts'

function item(name: string, quantity: number, unitPrice: number, trade = ''): QuoteDiffItem {
  return { trade, name, unit: '式', quantityMilli: quantity * 1000, unitPrice, amount: quantity * unitPrice }
}

function diff(overrides: Partial<QuoteVersionDiff>): QuoteVersionDiff {
  return {
    previousVersion: 1,
    added: [],
    removed: [],
    changed: [],
    discountBefore: 0,
    discountAfter: 0,
    totalBefore: 100000,
    totalAfter: 100000,
    totalDelta: 0,
    ...overrides,
  }
}

describe('quoteDiffSummary', () => {
  it('names the room of a line that only moved', () => {
    const line = item('乳膠漆', 12000, 1200)
    expect(quoteDiffSummary(diff({ totalDelta: 0, changed: [{ before: { ...line, space: '客廳' }, after: { ...line, space: '主臥' } }] }))).toContain('主要調整：乳膠漆空間 客廳→主臥')
  })

  it('says the total change and the main adjustments ordered by amount', () => {
    expect(
      quoteDiffSummary(
        diff({
          changed: [{ before: item('拆除工程', 3, 20000, '拆除'), after: item('拆除工程', 2, 20000, '拆除') }],
          added: [item('系統櫃', 1, 15000)],
          removed: [item('木作踢腳板', 1, 3000)],
          totalAfter: 92000,
          totalDelta: -8000,
        }),
      ),
    ).toBe('這版比上一版少 NT$ 8,000，主要調整：拆除工程數量 3→2、新增 系統櫃、刪除 木作踢腳板')
  })

  it('lists at most three adjustments and counts the rest', () => {
    expect(
      quoteDiffSummary(
        diff({
          added: [item('小燈', 1, 500), item('系統櫃', 1, 40000)],
          removed: [item('木作踢腳板', 1, 3000), item('窗簾', 1, 9000)],
          totalDelta: 28500,
        }),
      ),
    ).toBe('這版比上一版多 NT$ 28,500，主要調整：新增 系統櫃、刪除 窗簾、刪除 木作踢腳板等 4 項')
  })

  it('names a unit price change', () => {
    expect(
      quoteDiffSummary(
        diff({ changed: [{ before: item('油漆', 10, 800), after: item('油漆', 10, 1000) }], totalDelta: 2000 }),
      ),
    ).toBe('這版比上一版多 NT$ 2,000，主要調整：油漆單價 NT$ 800→NT$ 1,000')
  })

  it('says when business tax was added or dropped, but not when only its amount moved', () => {
    expect(quoteDiffSummary(diff({ taxBefore: 0, taxAfter: 5000, totalDelta: 5000 }))).toBe('這版比上一版多 NT$ 5,000，加 5% 營業稅')
    expect(quoteDiffSummary(diff({ taxBefore: 5000, taxAfter: 0, totalDelta: -5000 }))).toBe('這版比上一版少 NT$ 5,000，改為未稅')
    expect(quoteDiffSummary(diff({ taxBefore: 5000, taxAfter: 5100, totalDelta: 100 }))).toBe('')
  })

  it('says the discount change when nothing else changed', () => {
    expect(quoteDiffSummary(diff({ discountBefore: 0, discountAfter: 5000, totalDelta: -5000 }))).toBe(
      '這版比上一版少 NT$ 5,000，優惠折讓 NT$ 0→NT$ 5,000',
    )
  })

  it('says a discount on its own after the item changes', () => {
    expect(
      quoteDiffSummary(
        diff({ added: [item('系統櫃', 1, 15000)], discountBefore: 2000, discountAfter: 20000, totalDelta: -3000 }),
      ),
    ).toBe('這版比上一版少 NT$ 3,000，主要調整：新增 系統櫃；優惠折讓 NT$ 2,000→NT$ 20,000')
  })

  it('tells what is postponed apart from what is gone', () => {
    const later = (name: string, price: number) => ({ ...item(name, 1, price), later: true })
    expect(
      quoteDiffSummary(diff({ removed: [item('窗簾', 1, 9000), later('書架', 5000), later('主臥衣櫃', 92000)], discountAfter: 4000, totalDelta: -110000 })),
    ).toBe('這版比上一版少 NT$ 110,000，主要調整：刪除 窗簾；之後再做：主臥衣櫃、書架；優惠折讓 NT$ 0→NT$ 4,000')
    expect(quoteDiffSummary(diff({ removed: [1, 2, 3, 4].map((at) => later(`櫃子 ${at}`, 100 - at)), totalDelta: -390 }))).toBe('這版比上一版少 NT$ 390，之後再做：櫃子 1、櫃子 2、櫃子 3等 4 項')
  })

  it('says items moved even when the total stayed the same', () => {
    expect(
      quoteDiffSummary(
        diff({ added: [item('系統櫃', 1, 3000)], removed: [item('木作踢腳板', 1, 3000)] }),
      ),
    ).toBe('這版總計和上一版相同，主要調整：新增 系統櫃、刪除 木作踢腳板')
  })

  it('adds nothing when the versions are identical', () => {
    expect(quoteDiffSummary(diff({}))).toBe('')
  })
})

describe('design credit in the version diff', () => {
  it('is named apart from the discount', () => {
    const summary = quoteDiffSummary({
      previousVersion: 1, added: [], removed: [], changed: [], discountBefore: 0, discountAfter: 0, designCreditBefore: 0, designCreditAfter: 50000,
      totalBefore: 500000, totalAfter: 450000, totalDelta: -50000,
    })
    expect(summary).toBe('這版比上一版少 NT$ 50,000，設計費折抵 NT$ 0→NT$ 50,000')
  })
})

describe('quoteDiffSummary of wording changes', () => {
  const line = { trade: '木作', name: '系統櫃', unit: '式', quantityMilli: 1000, unitPrice: 60000, amount: 60000 }
  const same = { previousVersion: 1, added: [], removed: [], changed: [], discountBefore: 0, discountAfter: 0, totalBefore: 60000, totalAfter: 60000, totalDelta: 0 }

  it('names a changed brand and changed terms', () => {
    const changed = [{ before: { ...line, brandModel: '愛菲爾' }, after: { ...line, brandModel: '德國 EGGER' } }]
    expect(quoteDiffSummary({ ...same, changed, termsChanged: true })).toBe('這版總計和上一版相同，主要調整：系統櫃品牌型號改為 德國 EGGER，也改了備註與條款')
    expect(quoteDiffSummary({ ...same, termsChanged: true })).toBe('這版總計和上一版相同，改了備註與條款')
  })

  it('mentions replanned installments in a few words, but not those that only followed the total', () => {
    const period = { number: 1, name: '簽約', amount: 30000, percent: 50 }
    const installments = { added: [period], removed: [], changed: [], rescaled: 1 }
    expect(quoteDiffSummary({ ...same, installments })).toBe('這版總計和上一版相同，改了付款分期')
    expect(quoteDiffSummary({ ...same, installments, termsChanged: true })).toBe('這版總計和上一版相同，改了備註與條款、付款分期')
    expect(quoteDiffSummary({ ...same, installments, discountAfter: 1000, totalDelta: -1000 })).toBe('這版比上一版少 NT$ 1,000，優惠折讓 NT$ 0→NT$ 1,000，也改了付款分期')
    expect(quoteDiffSummary({ ...same, installments: { ...installments, added: [] } })).toBe('')
  })

  it('names changed exclusions, and not the terms they came from', () => {
    const exclusions = { added: ['家電'], removed: [], changed: [] }
    expect(quoteDiffSummary({ ...same, exclusions })).toBe('這版總計和上一版相同，改了不含的項目')
    expect(quoteDiffSummary({ ...same, termsChanged: true, exclusions: { ...exclusions, moved: ['燈具'] } })).toBe('這版總計和上一版相同，改了不含的項目')
  })
})

describe('signedMoney', () => {
  it('always says which way an amount goes', () => {
    expect([24000, -11400, 0].map((amount) => signedMoney(amount).replace('\u00a0', ' '))).toEqual(['+NT$ 24,000', '−NT$ 11,400', 'NT$ 0'])
  })
})

describe('wordingPieces', () => {
  const marked = (before: string, after: string) => Object.values(wordingPieces(before, after)).map((pieces) => pieces.filter(({ changed }) => changed).map(({ text }) => text).join(''))

  it('marks only the words that changed and never half a number', () => {
    expect(marked('報價有效期限 30 天', '報價有效期限 14 天')).toEqual(['30', '14'])
    expect(marked('有效 130 天', '有效 150 天')).toEqual(['130', '150'])
    expect(marked('冷氣設備', '冷氣設備與配管')).toEqual(['', '與配管'])
  })
})
