import { describe, expect, it } from 'vitest'
import { defaultYearEndYear, showYearEndEntry, yearEndVisible } from './yearEndCheck.ts'

describe('yearEndCheck', () => {
  it('shows the entry only from November to February', () => {
    expect(showYearEndEntry('2026-10-31')).toBe(false)
    expect(showYearEndEntry('2026-11-01')).toBe(true)
    expect(showYearEndEntry('2026-12-19')).toBe(true)
    expect(showYearEndEntry('2027-01-15')).toBe(true)
    expect(showYearEndEntry('2027-02-28')).toBe(true)
    expect(showYearEndEntry('2027-03-01')).toBe(false)
  })

  it('defaults to the year being closed', () => {
    expect(defaultYearEndYear('2026-11-01')).toBe('2026')
    expect(defaultYearEndYear('2026-12-31')).toBe('2026')
    expect(defaultYearEndYear('2027-01-01')).toBe('2026')
    expect(defaultYearEndYear('2027-02-28')).toBe('2026')
    expect(defaultYearEndYear('2027-06-10')).toBe('2027')
  })

  it('limits long lists until expanded', () => {
    const items = Array.from({ length: 12 }, (_, i) => i)
    expect(yearEndVisible(items, false)).toHaveLength(10)
    expect(yearEndVisible(items, true)).toHaveLength(12)
  })
})
