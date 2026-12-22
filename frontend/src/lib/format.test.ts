import { describe, expect, it } from 'vitest'
import { formatMoney, formatShortDateTime, formatQuantity, lineAmount, parseMoney, parseQuantity, runningTotals, unbrokenMoney, wholeAmounts } from './format.ts'

describe('format', () => {
  it('formats money as NT$ with thousands separators', () => {
    expect(formatMoney(1234567)).toBe('NT$ 1,234,567')
    expect(formatMoney(-30000)).toBe('-NT$ 30,000')
  })

  it('round-trips quantities in thousandths', () => {
    expect(parseQuantity('2.5')).toBe(2500)
    expect(parseQuantity('32.125')).toBe(32125)
    expect(parseQuantity('1.2345')).toBeNull()
    expect(parseQuantity('abc')).toBeNull()
    expect(formatQuantity(2500)).toBe('2.5')
    expect(formatQuantity(3000)).toBe('3')
  })

  it('parses whole-dollar amounts only', () => {
    expect(parseMoney('12,000')).toBe(12000)
    expect(parseMoney('12.5')).toBeNull()
  })

  it('matches the backend half-up rounding', () => {
    expect(lineAmount(2500, 3333)).toBe(8333)
    expect(lineAmount(1500, 3)).toBe(5)
    expect(lineAmount(-1500, 3)).toBe(-5)
  })

  it('builds running totals for milestone marks', () => {
    expect(runningTotals([100, 200, 50])).toEqual([100, 300, 350])
    expect(runningTotals([])).toEqual([])
  })
})

describe('formatShortDateTime', () => {
  it('shows month, day and 24-hour time in Taipei', () => {
    expect(formatShortDateTime('2026-12-10T14:02:45Z')).toBe('12/10 22:02')
    expect(formatShortDateTime('2026-12-31T16:05:00Z')).toBe('1/1 00:05')
  })
})

describe('wholeAmounts', () => {
  it('ties every amount in a sentence to its currency sign', () => {
    expect(wholeAmounts('已付 NT$ 1,000・尚待付款 NT$ 12,345,678')).toBe('已付 NT$\u00a01,000・尚待付款 NT$\u00a012,345,678')
    expect(unbrokenMoney(-85333)).toBe('-NT$\u00a085,333')
  })
})
