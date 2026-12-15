import { describe, expect, it } from 'vitest'
import { extendedValidUntil, formatValidUntil, quoteExpiresInDays } from './quoteValidity.ts'

describe('quote validity', () => {
  it('formats the date with slashes', () => {
    expect(formatValidUntil('2026-12-31')).toBe('2026/12/31')
  })

  it('extends from the later of the current date limit and today', () => {
    expect(extendedValidUntil('2027-01-09', '2026-12-10')).toBe('2027-02-08')
    expect(extendedValidUntil('2026-12-31', '2027-01-05')).toBe('2027-02-04')
    expect(extendedValidUntil('', '2026-12-10')).toBe('2027-01-09')
  })

  it('counts days left only within three Taipei days, today included', () => {
    expect(quoteExpiresInDays('2026-12-15', '2026-12-15')).toBe(0)
    expect(quoteExpiresInDays('2027-01-01', '2026-12-29')).toBe(3)
    expect(quoteExpiresInDays('2027-01-02', '2026-12-29')).toBeNull()
    expect(quoteExpiresInDays('2026-12-14', '2026-12-15')).toBeNull()
    expect(quoteExpiresInDays('', '2026-12-15')).toBeNull()
  })
})
