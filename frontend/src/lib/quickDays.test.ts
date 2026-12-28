import { describe, expect, it } from 'vitest'
import { laterDays, quickDays } from './quickDays.ts'

const sundaysOff = { offWeekdays: [0], offDates: [{ date: '2026-12-25', reason: '行憲紀念日' }] }

function shown(startsOn: string, today: string, workCalendar = sundaysOff, sundayWork = false): string[] {
  return quickDays(laterDays({ startsOn, workCalendar, sundayWork }, today), today).map(({ label, day }) => `${label} ${day}`)
}

describe('quick days', () => {
  it('counts working days after the planned day and adds next Monday', () => {
    expect(shown('2026-12-15', '2026-12-14')).toEqual(['晚 1 天 2026-12-16', '晚 2 天 2026-12-17', '晚 3 天 2026-12-18', '下週一 2026-12-21'])
  })

  it('skips Sundays and holidays and never repeats a date', () => {
    expect(shown('2026-12-24', '2026-12-23')).toEqual(['晚 1 天 2026-12-26', '晚 2 天 2026-12-28', '晚 3 天 2026-12-29'])
    expect(shown('2026-12-24', '2026-12-23', sundaysOff, true)).toEqual(['晚 1 天 2026-12-26', '晚 2 天 2026-12-27', '晚 3 天 2026-12-28'])
  })

  it('names the day really offered when nobody works on Monday', () => {
    const mondayOff = { offWeekdays: [0], offDates: [{ date: '2026-12-21', reason: '不施工日' }] }
    expect(shown('2026-12-15', '2026-12-14', mondayOff).at(-1)).toBe('下週二 2026-12-22')
  })

  it('leaves out the week when nobody works in it', () => {
    const offDates = ['21', '22', '23', '24', '25', '26'].map((day) => ({ date: `2026-12-${day}`, reason: '不施工日' }))
    expect(shown('2026-12-15', '2026-12-14', { offWeekdays: [0], offDates })).toHaveLength(3)
  })

  it('does not call a Monday further away next Monday', () => {
    expect(shown('2027-01-12', '2026-12-14').at(-1)).toBe('隔週的週一 2027-01-18')
  })

  it('counts from today once the planned day has passed', () => {
    expect(shown('2026-12-10', '2026-12-15')[0]).toBe('晚 1 天 2026-12-16')
  })

  it('counts from the day the crew really enters', () => {
    expect(shown('2026-12-20', '2026-12-18')[0]).toBe('晚 1 天 2026-12-22')
  })

  it('works for a case without a calendar', () => {
    expect(quickDays(laterDays({ startsOn: '2026-12-15' }, '2026-12-14'), '2026-12-14').map(({ day }) => day)).toEqual(['2026-12-16', '2026-12-17', '2026-12-18', '2026-12-21'])
  })

  it('drops days that passed while the page stayed open', () => {
    expect(quickDays(['2026-12-16', '2026-12-17', '2026-12-18', '2026-12-21'], '2026-12-17')[0]).toEqual({ label: '晚 2 天', day: '2026-12-17' })
  })
})
