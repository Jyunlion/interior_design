import { describe, expect, it } from 'vitest'
import type { Estimate } from '../api/types.ts'
import { compareWithEstimate } from './estimateCompare.ts'
import { estimateExplanation } from './estimateExplanation.ts'

const line = (name: string, low: number, high: number, included = true) => ({ name, included, low, high, basis: 'manual' as const, cases: 0 })

const estimate = {
  version: 1,
  givenAt: '2026-12-01T00:00:00Z',
  taxRate: 5,
  lines: [line('水電', 310000, 400000), line('木作', 400000, 550000), line('冷氣', 0, 0, false)],
  subtotal: { low: 710000, high: 950000 },
  total: { low: 745500, high: 997500 },
} as Estimate

const item = (trade: string, amount: number) => ({ trade, amount })

function explain(items: ReturnType<typeof item>[], taxRate = 5, discount = 0, credited = false) {
  const compared = compareWithEstimate(estimate, { items, discount, taxRate })
  return compared && estimateExplanation(compared, credited)
}

describe('estimateExplanation', () => {
  it('states the difference with tax on both sides and which trades caused it', () => {
    expect(explain([item('水電', 450000), item('木作', 500000), item('鋁窗', 60000), item('冷氣', 100000)], 5, 10000)).toBe(
      '這份報價 NT$ 1,155,000（含稅），比先前概算的最高 NT$ 997,500 多 NT$ 157,500。主要是「水電」比概算高，「鋁窗」概算沒有列到。概算時不包含的「冷氣」，這次有列進報價，共 NT$ 100,000（未稅）。',
    )
  })

  it('mentions excluded work even when the total stays inside the range', () => {
    expect(explain([item('水電', 350000), item('木作', 450000), item('冷氣工程', 80000)])).toBe('概算時不包含的「冷氣工程」，這次有列進報價，共 NT$ 80,000（未稅）。')
  })

  it('says how much lower the quote is, and leaves out the pre-credit total', () => {
    expect(explain([item('水電', 300000), item('木作', 400000)], 5, 0, true)).toBe('設計費折抵前，比先前概算的最低 NT$ 745,500 少 NT$ 10,500。')
  })

  it('compares without tax and says so when only one side has tax', () => {
    expect(explain([item('水電', 500000), item('木作', 550000)], 0)).toBe('這份報價 NT$ 1,050,000（兩邊都用未稅比），比先前概算的最高 NT$ 950,000 多 NT$ 100,000。主要是「水電」比概算高。')
  })

  it('says both sides are without tax when credited and only one side has tax', () => {
    expect(explain([item('水電', 500000), item('木作', 550000)], 0, 0, true)).toBe('設計費折抵前、兩邊都用未稅比，比先前概算的最高 NT$ 950,000 多 NT$ 100,000。主要是「水電」比概算高。')
  })

  it('has nothing to explain inside the range', () => {
    expect(explain([item('水電', 400000), item('木作', 550000)])).toBe('')
  })
})
