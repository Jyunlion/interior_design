import { describe, expect, it } from 'vitest'
import { fullDate, monthDay, monthName, slashDate, taipeiDay } from './dateText.ts'

describe('dateText', () => {
  it('drops leading zeros from the month and day', () => {
    expect(monthDay('2026-12-10')).toBe('12/10')
    expect(monthDay('2027-01-05')).toBe('1/5')
    expect(fullDate('2027-01-05')).toBe('2027/1/5')
  })

  it('names the month of a date or of a year and month', () => {
    expect(monthName('2026-03')).toBe('3 月')
    expect(monthName('2026-12-31')).toBe('12 月')
  })

  it('keeps leading zeros on formal dates', () => {
    expect(slashDate('2027-01-05')).toBe('2027/01/05')
  })

  it('reads the calendar day in Taipei', () => {
    expect(taipeiDay('2026-12-09T15:59:59Z')).toBe('2026-12-09')
    expect(taipeiDay('2026-12-09T16:00:00Z')).toBe('2026-12-10')
  })
})
