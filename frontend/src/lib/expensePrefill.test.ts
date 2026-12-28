import { describe, expect, it } from 'vitest'
import { crewPayExpense } from './crewPayExpense.ts'
import { expensePrefill } from './expensePrefill.ts'

describe('expensePrefill', () => {
  it('opens nothing without a payee or the add flag', () => {
    expect(expensePrefill(new URLSearchParams('tab=expenses'))).toBeUndefined()
  })

  it('reads the payee, trade, amount and note from the schedule link', () => {
    const params = new URLSearchParams({ tab: 'expenses', payee: '阿土', trade: '泥作', amount: '7500', note: '點工 5 工' })
    expect(expensePrefill(params)).toEqual({ payee: '阿土', trade: '泥作', amount: 7500, note: '點工 5 工' })
  })

  it('ignores an amount that is not a positive whole number', () => {
    for (const amount of ['-5', '12.5', 'abc', '0']) {
      expect(expensePrefill(new URLSearchParams({ payee: '阿土', amount }))?.amount).toBe(0)
    }
    expect(expensePrefill(new URLSearchParams('add=expense'))).toEqual({ payee: '', trade: '', amount: 0, note: '' })
  })
})

describe('crewPayExpense', () => {
  const days = [
    { workOn: '2026-12-10', workers: 3, note: '', reportedBy: '', reportedAt: '2026-12-10T09:00:00Z', correctedAt: null },
    { workOn: '2026-12-09', workers: 2, note: '', reportedBy: '', reportedAt: '2026-12-09T09:00:00Z', correctedAt: null },
  ]

  it('prefills the lump sum left after the crew claims', () => {
    expect(crewPayExpense({ agreedPay: 65000, dayRate: null, claimedPay: 20000 })).toEqual({ amount: 45000, note: '包工 議定 NT$ 65,000，已扣師傅請款 NT$ 20,000' })
    expect(crewPayExpense({ agreedPay: 65000, dayRate: null, claimedPay: 30000, chargedPay: 25000, directPay: 5000 })).toEqual({ amount: 35000, note: '包工 議定 NT$ 65,000，已扣師傅請款 NT$ 25,000、另外記的 NT$ 5,000' })
    expect(crewPayExpense({ agreedPay: 65000, dayRate: null, claimedPay: 0, directPay: 65000 })).toBeNull()
    expect(crewPayExpense({ agreedPay: 65000, dayRate: null, claimedPay: 0 })).toEqual({ amount: 65000, note: '包工 議定 NT$ 65,000' })
  })

  it('prefills the day-rate pay due', () => {
    expect(crewPayExpense({ agreedPay: null, dayRate: 2500, claimedPay: 5000, laborDays: days })).toEqual({ amount: 7500, note: '點工 5 工 × 每工 NT$ 2,500，已扣師傅請款 NT$ 5,000' })
  })

  it('prefills nothing when nothing is left or no pay is agreed', () => {
    expect(crewPayExpense({ agreedPay: 65000, dayRate: null, claimedPay: 65000 })).toBeNull()
    expect(crewPayExpense({ agreedPay: 65000, dayRate: null, claimedPay: 70000 })).toBeNull()
    expect(crewPayExpense({ agreedPay: null, dayRate: 2500, claimedPay: 12500, laborDays: days })).toBeNull()
    expect(crewPayExpense({ agreedPay: null, dayRate: null, claimedPay: 0 })).toBeNull()
  })
})
