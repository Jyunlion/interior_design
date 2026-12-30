import { describe, expect, it } from 'vitest'
import { dayAfterKey, monthsTitle, turnWeeks, weeksFrom, weeksShowing, weekStart } from './calendarWeeks.ts'

describe('calendar weeks', () => {
  it('starts on the Sunday before the day and runs on into the next month', () => {
    expect(weekStart('2026-12-30')).toBe('2026-12-27')
    expect(weekStart('2027-01-03')).toBe('2027-01-03')
    const weeks = weeksFrom('2026-12-27')
    expect(weeks).toHaveLength(5)
    expect(weeks[0]).toEqual(['2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02'])
    expect(weeks[4][6]).toBe('2027-01-30')
  })

  it('names the months in view', () => {
    expect(monthsTitle('2026-12-27')).toBe('2026 年 12 月～1 月')
    expect(monthsTitle('2027-05-02')).toBe('2027 年 5 月～6 月')
    expect(monthsTitle('2026-03-01')).toBe('2026 年 3 月～4 月')
  })

  it('keeps the weeks in place while the day is still in view', () => {
    expect(weeksShowing('2026-12-27', '2027-01-30')).toBe('2026-12-27')
    expect(weeksShowing('2026-12-27', '2027-01-31')).toBe('2027-01-31')
    expect(weeksShowing('2026-12-27', '2026-12-26')).toBe('2026-12-20')
    expect(turnWeeks('2026-12-27', 1)).toBe('2027-01-24')
    expect(turnWeeks('2027-01-24', -1)).toBe('2026-12-27')
  })

  it('moves by day, week and four weeks from the keyboard', () => {
    expect(dayAfterKey('ArrowRight', '2026-12-31')).toBe('2027-01-01')
    expect(dayAfterKey('ArrowUp', '2027-01-01')).toBe('2026-12-25')
    expect(dayAfterKey('Home', '2027-01-01')).toBe('2026-12-27')
    expect(dayAfterKey('End', '2027-01-01')).toBe('2027-01-02')
    expect(dayAfterKey('PageDown', '2027-01-01')).toBe('2027-01-29')
    expect(dayAfterKey('Enter', '2027-01-01')).toBeNull()
  })
})
