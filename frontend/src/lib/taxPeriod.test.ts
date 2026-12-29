import { describe, expect, it } from 'vitest'
import { defaultTaxPeriod, isCurrentTaxPeriod, isTaxPeriod, taxPeriodLabel, taxPeriodOptions } from './taxPeriod.ts'

describe('tax periods', () => {
  it('defaults to the most recent completed two-month period', () => {
    expect(defaultTaxPeriod('2026-12-19')).toBe('2026-09')
    expect(defaultTaxPeriod('2026-11-01')).toBe('2026-09')
    expect(defaultTaxPeriod('2027-01-05')).toBe('2026-11')
    expect(defaultTaxPeriod('2027-02-28')).toBe('2026-11')
    expect(defaultTaxPeriod('2027-03-01')).toBe('2027-01')
  })

  it('lists periods newest first and knows the current one', () => {
    expect(['2027-01', '2026-11'].map((period) => isCurrentTaxPeriod(period, '2027-02-10'))).toEqual([true, false])
    const options = taxPeriodOptions('2027-02-10', 4)
    expect(options.map((option) => option.period)).toEqual(['2027-01', '2026-11', '2026-09', '2026-07'])
    expect(options[0]).toEqual({ period: '2027-01', label: '2027 年 1–2 月' })
    expect(options[1].label).toBe('2026 年 11–12 月')
  })

  it('accepts only odd start months', () => {
    expect(isTaxPeriod('2026-11')).toBe(true)
    expect(isTaxPeriod('2026-01')).toBe(true)
    expect(isTaxPeriod('2026-12')).toBe(false)
    expect(isTaxPeriod('2026-13')).toBe(false)
    expect(isTaxPeriod('')).toBe(false)
    expect(taxPeriodLabel('2026-03')).toBe('2026 年 3–4 月')
  })
})
