import { describe, expect, it } from 'vitest'
import { agreedBreakdowns, agreedShares, expectedLabel } from './moneyLineState.ts'

describe('agreed installment shares', () => {
  it('keeps the agreed percentages when a change order is merged into a period', () => {
    const lines = [
      { amount: 160900, changes: [52000] },
      { amount: 145200, changes: [] },
      { amount: 108900, changes: [] },
    ]
    expect(agreedShares(lines)).toEqual(['30%', '40%', '30%'])
    expect(agreedBreakdowns(lines)).toEqual(['30%：NT$ 108,900＋追加 NT$ 52,000', '40%', '30%'])
  })

  it('shows deductions and a period made only of change orders', () => {
    const lines = [
      { amount: 30000, changes: [] },
      { amount: 55000, changes: [-15000] },
      { amount: 3000, changes: [3000] },
    ]
    expect(agreedBreakdowns(lines)).toEqual(['30%', '70%：NT$ 70,000－減少 NT$ 15,000', '變更單追加 NT$ 3,000'])
  })
})

describe('expected billing timing', () => {
  it('tells the client the first period is billed after signing', () => {
    expect(expectedLabel({ after: 'quote_confirmed' }, '2026-12-10')).toBe('簽約後請款')
    expect(expectedLabel({ after: 'quote_confirmed', soon: true }, '2026-12-10')).toBe('近期請款')
  })
})
