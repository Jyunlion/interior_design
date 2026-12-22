import { describe, expect, it } from 'vitest'
import type { ShareInstallments } from '../api/types.ts'
import { agreedBreakdowns, agreedShares, expectedLabel, signedChangesText } from './moneyLineState.ts'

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

describe('installments that no longer add up to the quote', () => {
  const plan = (amounts: number[], signedChanges?: number, planned = false) =>
    ({ planned, paid: 0, thisTime: 0, after: 0, signedChanges, lines: amounts.map((amount) => ({ name: '期', amount, status: 'pending' })) }) as ShareInstallments

  it('explains the difference by the signed change orders', () => {
    expect(signedChangesText(plan([829500, 1229500, 796000], 90000), 2765000)).toBe('各期合計 NT$ 2,855,000＝這份報價 NT$ 2,765,000＋已簽的變更單 NT$ 90,000')
    expect(signedChangesText(plan([829500, 1105500, 800000], -30000), 2765000)).toBe('各期合計 NT$ 2,735,000＝這份報價 NT$ 2,765,000－已簽的變更單減少 NT$ 30,000')
  })

  it('says nothing when the sums match, before confirming, or when changes do not explain the difference', () => {
    expect(signedChangesText(plan([2765000]), 2765000)).toBe('')
    expect(signedChangesText(plan([2765000], 90000), 2765000)).toBe('')
    expect(signedChangesText(plan([2855000], 90000, true), 2765000)).toBe('')
  })
})

describe('expected billing timing', () => {
  it('tells the client the first period is billed after signing', () => {
    expect(expectedLabel({ after: 'quote_confirmed' }, '2026-12-10')).toBe('簽約後請款')
    expect(expectedLabel({ after: 'quote_confirmed', soon: true }, '2026-12-10')).toBe('近期請款')
  })
})
