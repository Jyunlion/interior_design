import { describe, expect, it } from 'vitest'
import type { WorkCalendar } from '../api/types.ts'
import { addWorkingDays, endAfterWorkingDays, nextWorkingDay, offDaysBetween, offDaysText, offReason, shiftedEntryText, shiftLater, workingDaysBetween } from './workCalendar.ts'

const calendar: WorkCalendar = {
  offWeekdays: [0],
  offDates: [
    { date: '2026-12-23', reason: '不施工日' },
    { date: '2026-12-25', reason: '行憲紀念日' },
  ],
}

describe('workCalendar', () => {
  it('says which day everyone will see when the crew cannot enter on the chosen day', () => {
    expect(shiftedEntryText(calendar, '2026-12-27', '2026-12-30', false)).toBe('12/27（日）不能施工，師傅和業主看到的進場日會是 12/28（一）。')
    expect(shiftedEntryText(calendar, '2026-12-27', '2026-12-30', true)).toBe('')
    expect(shiftedEntryText(calendar, '2026-12-28', '2026-12-30', false)).toBe('')
    expect(shiftedEntryText(calendar, '2026-12-27', '', false)).toBe('這樣排沒有一天能施工，最近可以施工的是 12/28（一）。')
  })

  it('moves a start date off non-working days to the next working day', () => {
    expect(nextWorkingDay(calendar, '2026-12-21')).toBe('2026-12-21')
    expect(nextWorkingDay(calendar, '2026-12-20')).toBe('2026-12-21')
    expect(nextWorkingDay(calendar, '2026-12-23')).toBe('2026-12-24')
    expect(nextWorkingDay({ offWeekdays: [0], offDates: [{ date: '2026-12-21', reason: '停工' }] }, '2026-12-20')).toBe('2026-12-22')
    expect(nextWorkingDay(undefined, '2026-12-20')).toBe('2026-12-20')
    expect(nextWorkingDay({ offWeekdays: [0, 1, 2, 3, 4, 5, 6], offDates: [] }, '2026-12-20')).toBe('2026-12-20')
  })

  it('names the reason a day is off', () => {
    expect(offReason(calendar, '2026-12-20')).toBe('週日')
    expect(offReason(calendar, '2026-12-25')).toBe('行憲紀念日')
    expect(offReason(calendar, '2026-12-21')).toBe('')
    expect(offReason(undefined, '2026-12-20')).toBe('')
  })

  it('adds working days skipping off days', () => {
    expect(addWorkingDays(calendar, '2026-12-22', 3)).toBe('2026-12-28')
    expect(addWorkingDays(calendar, '2026-12-22', 0)).toBe('2026-12-22')
    expect(addWorkingDays(undefined, '2026-12-22', 3)).toBe('2026-12-25')
    expect(addWorkingDays({ offWeekdays: [0, 1, 2, 3, 4, 5, 6], offDates: [] }, '2026-12-22', 2)).toBe('2026-12-24')
  })

  it('moves a later date by the working days another date moved', () => {
    expect(shiftLater(calendar, '2026-12-22', '2026-12-19', '2026-12-21')).toBe('2026-12-24')
    expect(shiftLater(calendar, '2026-12-22', '2026-12-19', '2026-12-20')).toBe('2026-12-22')
    expect(shiftLater(undefined, '2026-12-22', '2026-12-19', '2026-12-21')).toBe('2026-12-24')
    expect(shiftLater({ offWeekdays: [0, 1, 2, 3, 4, 5, 6], offDates: [] }, '2026-12-22', '2026-12-19', '2026-12-21')).toBe('2026-12-24')
  })

  it('counts and lists off days in a range', () => {
    expect(workingDaysBetween(calendar, '2026-12-21', '2026-12-27')).toBe(4)
    expect(offDaysBetween(calendar, '2026-12-24', '2026-12-27')).toEqual([
      { date: '2026-12-25', reason: '行憲紀念日' },
      { date: '2026-12-27', reason: '週日' },
    ])
    expect(offDaysBetween(calendar, '2026-12-24', '')).toEqual([])
  })

  it('finds the end date that keeps a number of working days', () => {
    expect(endAfterWorkingDays(calendar, '2026-12-24', 3)).toBe('2026-12-28')
    expect(endAfterWorkingDays(calendar, '2026-12-27', 1)).toBe('2026-12-27')
    expect(endAfterWorkingDays(undefined, '2026-12-24', 3)).toBe('2026-12-26')
  })

  it('writes off days briefly', () => {
    expect(offDaysText(offDaysBetween(calendar, '2026-12-23', '2026-12-27'))).toBe('12/23（三）不施工日、12/25（五）行憲紀念日、12/27（日）')
    expect(offDaysText(offDaysBetween(calendar, '2026-12-01', '2027-01-31'), 2)).toMatch(/等 \d+ 天$/)
  })
})
