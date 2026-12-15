import { describe, expect, it } from 'vitest'
import { extendedValidUntil, formatValidUntil } from './quoteValidity.ts'

describe('quote validity', () => {
  it('formats the date with slashes', () => {
    expect(formatValidUntil('2026-12-31')).toBe('2026/12/31')
  })

  it('extends from the later of the current date limit and today', () => {
    expect(extendedValidUntil('2027-01-09', '2026-12-10')).toBe('2027-02-08')
    expect(extendedValidUntil('2026-12-31', '2027-01-05')).toBe('2027-02-04')
    expect(extendedValidUntil('', '2026-12-10')).toBe('2027-01-09')
  })
})
