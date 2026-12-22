import { describe, expect, it } from 'vitest'
import { businessTax, quoteAmounts } from './tax.ts'

describe('businessTax', () => {
  it('rounds 5% to the nearest dollar like the server', () => {
    expect(businessTax(100000, 5)).toBe(5000)
    expect(businessTax(10, 5)).toBe(1)
    expect(businessTax(9, 5)).toBe(0)
    expect(businessTax(-30, 5)).toBe(-2)
    expect(businessTax(100000, 0)).toBe(0)
  })

  it('taxes the subtotal after the discount', () => {
    expect(quoteAmounts(110000, 10000, 5)).toEqual({ subtotal: 110000, discount: 10000, designCredit: 0, tax: 5000, total: 105000 })
  })
})
