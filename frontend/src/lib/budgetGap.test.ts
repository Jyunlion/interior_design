import { describe, expect, it } from 'vitest'
import { budgetGap, topTrades } from './budgetGap.ts'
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
