import { describe, expect, it } from 'vitest'
import { annualMonthLabel, annualYearOptions, defaultAnnualYear, isAnnualYear } from './annualSummary.ts'

describe('annual summary years', () => {
  it('defaults to this year, or last year during January', () => {
    expect(defaultAnnualYear('2026-12-19')).toBe('2026')
    expect(defaultAnnualYear('2026-02-01')).toBe('2026')
    expect(defaultAnnualYear('2027-01-31')).toBe('2026')
  })

  it('accepts four-digit years up to this year', () => {
    expect(isAnnualYear('2026', '2026-12-19')).toBe(true)
    expect(isAnnualYear('2000', '2026-12-19')).toBe(true)
    expect(isAnnualYear('2027', '2026-12-19')).toBe(false)
    expect(isAnnualYear('1999', '2026-12-19')).toBe(false)
    expect(isAnnualYear('26', '2026-12-19')).toBe(false)
  })

  it('lists recent years newest first', () => {
    expect(annualYearOptions('2026-12-19', 3)).toEqual(['2026', '2025', '2024'])
  })

  it('labels months', () => {
    expect(annualMonthLabel('2026-03')).toBe('3 月')
  })
})
