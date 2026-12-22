import { describe, expect, it } from 'vitest'
import { afterSignGap, afterSignText, budgetGap, pendingChangesText, topTrades } from './budgetGap.ts'
import { quoteAmounts } from './tax.ts'

describe('budgetGap', () => {
  it('is hidden without a budget', () => {
    expect(budgetGap(0, 500000)).toBeNull()
    expect(budgetGap(undefined, 500000)).toBeNull()
  })

  it('compares the tax-included total after discount', () => {
    const { total } = quoteAmounts(1_000_000, 20_000, 5)
    expect(total).toBe(1_029_000)
    expect(budgetGap(1_000_000, total)).toEqual({ budget: 1_000_000, total: 1_029_000, gap: 29_000, overPercent: 2.9, state: 'slightlyOver' })
  })

  it('is within budget when the discount brings the total down', () => {
    const { total } = quoteAmounts(1_050_000, 60_000, 0)
    expect(budgetGap(1_000_000, total)).toMatchObject({ gap: -10_000, overPercent: 0, state: 'within' })
  })

  it('treats exactly 10% over as slightly over and more as over', () => {
    expect(budgetGap(1_000_000, 1_100_000)?.state).toBe('slightlyOver')
    expect(budgetGap(1_000_000, 1_100_001)?.state).toBe('over')
    expect(budgetGap(1_000_000, 1_250_000)).toMatchObject({ gap: 250_000, overPercent: 25, state: 'over' })
  })

  it('counts an exact match as within budget', () => {
    expect(budgetGap(800_000, 800_000)?.state).toBe('within')
  })
})

describe('topTrades', () => {
  it('lists the three largest trades with their share of the priced trades', () => {
    const items = [
      { trade: '木作', amount: 400_000 },
      { trade: '水電', amount: 150_000 },
      { trade: '木作', amount: 100_000 },
      { trade: '油漆', amount: 120_000 },
      { trade: '', amount: 30_000 },
      { trade: '泥作', amount: 200_000 },
      { trade: '泥作', amount: -40_000 },
    ]
    expect(topTrades(items)).toEqual([
      { trade: '木作', amount: 500_000, percent: 52 },
      { trade: '泥作', amount: 160_000, percent: 17 },
      { trade: '水電', amount: 150_000, percent: 16 },
    ])
  })

  it('skips trades that are only deductions and returns nothing for an empty quote', () => {
    expect(topTrades([{ trade: '拆除', amount: -5000 }, { trade: '木作', amount: 10000 }])).toEqual([{ trade: '木作', amount: 10000, percent: 100 }])
    expect(topTrades([])).toEqual([])
  })
})

describe('change orders against the budget', () => {
  it('describes pending change orders with their net sign', () => {
    expect(pendingChangesText(0, 0)).toBe('')
    expect(pendingChangesText(2, 31_500)).toBe('另有 2 張待簽變更單 +NT$ 31,500')
    expect(pendingChangesText(1, -8_000)).toBe('另有 1 張待簽變更單 −NT$ 8,000')
  })

  it('adds the draft change order to the contract total', () => {
    const over = afterSignGap(1_000_000, 980_000, 52_500)
    expect(over).toMatchObject({ total: 1_032_500, gap: 32_500, state: 'slightlyOver' })
    expect(afterSignText(over!)).toBe('簽了之後：超出預算 NT$ 32,500（3.3%）')
    expect(afterSignText(afterSignGap(1_000_000, 980_000, -30_000)!)).toBe('簽了之後：仍在預算內，還剩 NT$ 50,000')
    expect(afterSignText(afterSignGap(1_000_000, 980_000, 20_000)!)).toBe('簽了之後：剛好用完預算')
  })

  it('is hidden without a budget or a contract', () => {
    expect(afterSignGap(0, 980_000, 10_000)).toBeNull()
    expect(afterSignGap(1_000_000, 0, 10_000)).toBeNull()
  })
})
