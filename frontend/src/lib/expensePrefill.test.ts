import { describe, expect, it } from 'vitest'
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
