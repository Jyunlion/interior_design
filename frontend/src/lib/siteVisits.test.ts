import { describe, expect, it } from 'vitest'
import type { WorkCalendar } from '../api/types.ts'
import { dayOfVisit, emptyDaysBefore, photosOf, restReason, untilText, visitGroup, visitTape } from './siteVisits.ts'

const today = '2026-12-22'
const calendar: WorkCalendar = { offWeekdays: [0, 6], offDates: [] }
const visit = (startsOn: string, endsOn: string, doneAt: string | null = null) => ({ startsOn, endsOn, doneAt })

describe('visitGroup', () => {
  it.each([
    ['now', visit('2026-12-21', '2026-12-23'), false],
    ['now', visit(today, today), false],
    ['coming', visit('2026-12-23', '2026-12-24'), false],
    ['closing', visit('2026-12-14', '2026-12-21'), false],
    ['closing', visit('2026-12-21', '2026-12-24', '2026-12-22T01:00:00Z'), false],
    ['finished', visit('2026-12-14', '2026-12-16', '2026-12-16T01:00:00Z'), true],
  ] as const)('puts it in %s', (group, dates, settled) => {
    expect(visitGroup(dates, calendar, today, settled)).toBe(group)
  })
})

describe('a day the site cannot work', () => {
  const holiday: WorkCalendar = { offWeekdays: [0], offDates: [{ date: today, reason: '颱風停工' }] }

  it('has nobody on site, except crews that work on their own days', () => {
    expect(visitGroup(visit('2026-12-21', '2026-12-24'), holiday, today, false)).toBe('resting')
    expect(visitGroup(visit('2026-12-21', '2026-12-24'), undefined, today, false)).toBe('now')
    const sunday = '2026-12-20'
    expect(visitGroup(visit('2026-12-18', '2026-12-24'), holiday, sunday, false)).toBe('resting')
    expect(visitGroup({ ...visit('2026-12-18', '2026-12-24'), sundayWork: true }, holiday, sunday, false)).toBe('now')
    expect(restReason({}, holiday, today)).toBe('颱風停工')
  })

  it('counts the days done so far instead of calling today one of them', () => {
    const tape = visitTape(visit('2026-12-18', '2026-12-24'), holiday, today)
    expect(tape).toEqual({ days: 5, gone: 3 })
    expect(dayOfVisit(tape, true)).toBe('已做 3 天，共 5 天')
    expect(dayOfVisit({ days: 5, gone: 0 }, true)).toBe('')
  })
})

describe('visitTape', () => {
  it('has a tick for every working day and is filled up to today', () => {
    expect(visitTape(visit('2026-12-18', '2026-12-24'), calendar, today)).toEqual({ days: 5, gone: 3 })
    expect(visitTape(visit('2026-12-23', '2026-12-24'), calendar, today)).toEqual({ days: 2, gone: 0 })
    expect(visitTape(visit('2026-12-14', '2026-12-16'), calendar, today)).toEqual({ days: 3, gone: 3 })
    expect(visitTape(visit('2026-12-19', '2026-12-20'), calendar, today)).toEqual({ days: 1, gone: 1 })
  })

  it('says which day it is only for work of several days', () => {
    expect(dayOfVisit({ days: 5, gone: 3 })).toBe('第 3 天，共 5 天')
    expect(dayOfVisit({ days: 1, gone: 1 })).toBe('')
  })
})

describe('emptyDaysBefore', () => {
  it('counts working days without anybody, from today or the last crew still to finish', () => {
    expect(emptyDaysBefore(visit('2026-12-29', '2026-12-30'), [], calendar, today)).toBe(4)
    expect(emptyDaysBefore(visit('2026-12-29', '2026-12-30'), [visit('2026-12-23', '2026-12-25')], calendar, today)).toBe(1)
    expect(emptyDaysBefore(visit('2026-12-24', '2026-12-30'), [visit('2026-12-23', '2026-12-28')], calendar, today)).toBe(0)
  })
})

it('counts a photo once and says how soon the next crew comes', () => {
  expect(photosOf({ photoIds: [1, 2], photoItems: [{ id: 1, name: '管線', photoIds: [2, 3], waived: false }] })).toBe(3)
  expect(untilText('2026-12-23', today)).toBe('明天進場')
  expect(untilText('2026-12-28', today)).toBe('6 天後進場')
})
