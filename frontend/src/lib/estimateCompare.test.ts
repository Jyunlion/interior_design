import { describe, expect, it } from 'vitest'
import type { Estimate } from '../api/types.ts'
import { compareWithEstimate, estimateSeenBefore, estimateToCompare } from './estimateCompare.ts'

const line = (name: string, low: number, high: number, included = true) => ({ name, included, low, high, basis: 'manual' as const, cases: 0 })

const estimate = {
  version: 1,
  givenAt: '2026-12-01T00:00:00Z',
  taxRate: 5,
  lines: [line('水電', 310000, 400000), line('木作', 400000, 550000), line('油漆', 50000, 80000), line('冷氣', 0, 0, false)],
  subtotal: { low: 760000, high: 1030000 },
  total: { low: 798000, high: 1081500 },
} as Estimate

const item = (trade: string, amount: number) => ({ trade, amount })

describe('compareWithEstimate', () => {
  it('compares each group untaxed and the total with tax, after the discount', () => {
    const compared = compareWithEstimate(estimate, { items: [item('水電工程', 420000), item('木作', 500000), item('冷氣', 150000), item('', 30000)], discount: 20000, taxRate: 5 })
    expect(compared?.groups.map(({ name, amount, state }) => [name, amount, state])).toEqual([
      ['水電', 420000, 'above'],
      ['木作', 500000, 'within'],
      ['油漆', 0, 'missing'],
    ])
    expect(compared?.extras).toEqual([
      { name: '冷氣', amount: 150000, excluded: true },
      { name: '其他', amount: 30000, excluded: false },
    ])
    expect(compared).toMatchObject({ amount: 1134000, over: 52500, under: 0, taxIncluded: true, taxDiffers: false })
  })

  it('compares without tax when only one side has tax', () => {
    const compared = compareWithEstimate(estimate, { items: [item('水電', 1030000)], discount: 0, taxRate: 0 })
    expect(compared).toMatchObject({ amount: 1030000, range: { low: 760000, high: 1030000 }, over: 0, taxIncluded: false, taxDiffers: true })
  })

  it('has nothing to compare before the quote is priced and reports a low total', () => {
    expect(compareWithEstimate(estimate, { items: [item('水電', 0)], discount: 0, taxRate: 5 })).toBeNull()
    expect(compareWithEstimate(estimate, { items: [item('水電', 300000)], discount: 0, taxRate: 5 })).toMatchObject({ under: 483000, over: 0 })
  })
})

describe('estimateSeenBefore', () => {
  it('only counts an estimate the client was given before the quote and whose link still works', () => {
    const first = { ...estimate, shareToken: 'v1' }
    const later = { ...first, version: 2, givenAt: '2026-12-20T00:00:00Z', shareToken: 'v2' }
    expect(estimateSeenBefore([later, first], '2026-12-10T00:00:00Z')).toBe(first)
    expect(estimateSeenBefore([later, first], null)).toBe(later)
    expect(estimateSeenBefore([{ ...first, givenAt: null }, { ...first, shareToken: '' }], null)).toBeNull()
  })
})

describe('estimateToCompare', () => {
  it('uses what the client saw, then a priced draft', () => {
    const draft = { ...estimate, version: 2, givenAt: null }
    expect(estimateToCompare([draft, estimate])).toBe(estimate)
    expect(estimateToCompare([draft])).toBe(draft)
    expect(estimateToCompare([{ ...draft, total: { low: 0, high: 0 } }])).toBeNull()
  })
})
