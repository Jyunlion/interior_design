import { describe, expect, it } from 'vitest'
import type { ScheduledCrew } from '../api/types.ts'
import { boardDates, boardRows } from './scheduleBoard.ts'
import { bookDaysPath, canChange, changedDates, dayEdge, draggedChange, isChanged, monthSpans, pickedDays, proposedClash, proposedSpan, stepChange, unchanged } from './scheduleDrag.ts'

const today = '2026-12-21'
const board = boardDates(today, 28)
const calendar = { offWeekdays: [0], offDates: [{ date: '2026-12-25', reason: '行憲紀念日' }] }

function crew(startsOn: string, endsOn: string, patch: Partial<ScheduledCrew> = {}): ScheduledCrew {
  return { id: 1, caseId: 1, caseName: '王宅', caseAddress: '', siteRules: '', trade: '水電', crewName: '阿明', crewPhone: '', startsOn, endsOn, note: '', confirmedAt: null, confirmedBy: '', doneAt: null, doneBy: '', doneNote: '', unfinished: [], photoIds: [], reschedule: null, agreedPay: null, sundayWork: false, claimedPay: 0, ...patch }
}

const dragged = (visit: ScheduledCrew, edge: 'moved' | 'extended', offset: number) => {
  const { startsOn, endsOn } = changedDates(visit, calendar, draggedChange(visit, calendar, edge, offset, today))
  return `${startsOn.slice(5)} ${endsOn.slice(5)}`
}

describe('dragging a whole visit', () => {
  const visit = crew('2026-12-23', '2026-12-24')

  it('keeps the number of working days and skips days off', () => {
    expect(dragged(visit, 'moved', 1)).toBe('12-24 12-26')
    expect(dragged(visit, 'moved', 2)).toBe('12-26 12-28')
    expect(dragged(visit, 'moved', 3)).toBe('12-26 12-28')
    expect(dragged(visit, 'moved', 4)).toBe('12-28 12-29')
  })

  it('starts on the working day at or after the day it is dropped on, also when dragged earlier', () => {
    const monday = crew('2026-12-28', '2026-12-29')
    expect(dragged(monday, 'moved', -1)).toBe('12-28 12-29')
    expect(dragged(monday, 'moved', -2)).toBe('12-26 12-28')
    expect(dragged(monday, 'moved', -3)).toBe('12-26 12-28')
  })

  it('works on Sundays only for a crew that agreed to', () => {
    const saturday = { ...crew('2026-12-26', '2026-12-26') }
    expect(dragged(saturday, 'moved', 1)).toBe('12-28 12-28')
    expect(dragged({ ...saturday, sundayWork: true }, 'moved', 1)).toBe('12-27 12-27')
  })

  it('never goes before today and is unchanged when dropped back', () => {
    expect(dragged(visit, 'moved', -9)).toBe('12-21 12-22')
    expect(isChanged(draggedChange(visit, calendar, 'moved', 0, today))).toBe(false)
  })

  it('leaves started, finished and rescheduling crews where they are', () => {
    const started = crew('2026-12-18', '2026-12-23')
    expect(canChange(started, today)).toEqual({ moved: false, extended: true })
    expect(canChange(crew('2026-12-23', '2026-12-24', { doneAt: '2026-12-21T02:00:00Z' }), today)).toEqual({ moved: false, extended: false })
    expect(canChange(crew('2026-12-23', '2026-12-24', { reschedule: { startsOn: '2026-12-28', endsOn: '2026-12-29', reason: '下雨' } as ScheduledCrew['reschedule'] }), today)).toEqual({ moved: false, extended: false })
    expect(dragged(started, 'moved', 3)).toBe('12-18 12-23')
  })
})

describe('dragging the last day', () => {
  it('stops at the last working day reached', () => {
    const visit = crew('2026-12-23', '2026-12-24')
    expect(dragged(visit, 'extended', 1)).toBe('12-23 12-24')
    expect(dragged(visit, 'extended', 2)).toBe('12-23 12-26')
    expect(dragged(visit, 'extended', 3)).toBe('12-23 12-26')
    expect(dragged({ ...visit, sundayWork: true }, 'extended', 3)).toBe('12-23 12-27')
  })

  it('keeps at least the first day, or today for a crew at work', () => {
    expect(dragged(crew('2026-12-23', '2026-12-28'), 'extended', -9)).toBe('12-23 12-23')
    expect(dragged(crew('2026-12-23', '2026-12-28'), 'extended', -1)).toBe('12-23 12-26')
    expect(dragged(crew('2026-12-18', '2026-12-23'), 'extended', -9)).toBe('12-18 12-21')
  })
})

describe('stepping with keys or buttons', () => {
  it('moves and stretches by working days, and stays put at the limits', () => {
    const visit = crew('2026-12-21', '2026-12-22')
    expect(stepChange(visit, calendar, unchanged, 'moved', -1, today)).toBe(unchanged)
    const later = stepChange(visit, calendar, unchanged, 'moved', 1, today)
    expect(changedDates(visit, calendar, stepChange(visit, calendar, later, 'extended', 1, today))).toEqual({ startsOn: '2026-12-22', endsOn: '2026-12-24' })
  })
})

describe('the proposed dates on the board', () => {
  it('marks days off and clashes, and what goes past the edges', () => {
    const proposed = { crew: crew('2026-12-21', '2026-12-22'), dates: { startsOn: '2026-12-24', endsOn: '2026-12-28' } }
    const other = crew('2026-12-28', '2026-12-28', { id: 2, caseId: 2, caseName: '林宅' })
    const sameSite = crew('2026-12-24', '2026-12-24', { id: 3 })
    const clash = proposedClash(proposed, calendar, [proposed.crew, other, sameSite], board)
    expect(clash).toEqual({ days: ['2026-12-28'], sites: '林宅' })
    expect(proposedSpan(proposed, calendar, board, clash.days)).toEqual({ start: 3, span: 5, days: ['work', 'off', 'work', 'off', 'clash'], startsEarlier: false, endsLater: false })
    expect(proposedSpan(proposed, calendar, board.slice(5, 6), [])).toMatchObject({ start: 0, span: 1, startsEarlier: true, endsLater: true })
    expect(proposedSpan(proposed, calendar, board.slice(20), [])).toBeNull()
  })
})

describe('dragging over empty days', () => {
  const [row] = boardRows({ from: today, today, days: 28, sites: [{ caseId: 1, caseName: '王宅', workCalendar: calendar }], crews: [crew('2026-12-21', '2026-12-22')], appointments: [], clashes: [] })

  it('books from the first to the last free day in either direction', () => {
    expect(pickedDays(row.days, 2, 5)).toEqual({ startsOn: '2026-12-23', endsOn: '2026-12-26', start: 2, span: 4, workDays: 3 })
    expect(pickedDays(row.days, 6, 0)).toEqual({ startsOn: '2026-12-23', endsOn: '2026-12-26', start: 2, span: 4, workDays: 3 })
    expect(pickedDays(row.days, 0, 1)).toBeNull()
  })

  it('fills both dates in the form, or one for a single day', () => {
    expect(bookDaysPath(1, { startsOn: '2026-12-23', endsOn: '2026-12-26' })).toBe('/cases/1?tab=schedule&add=crew&on=2026-12-23&until=2026-12-26')
    expect(bookDaysPath(1, { startsOn: '2026-12-23', endsOn: '2026-12-23' })).toBe('/cases/1?tab=schedule&add=crew&on=2026-12-23')
  })
})

describe('week and month edges', () => {
  it('names each month once and marks Mondays and first days', () => {
    expect(monthSpans(board)).toEqual([
      { label: '12 月', start: 0, span: 11 },
      { label: '1 月', start: 11, span: 17 },
    ])
    expect(['2026-12-21', '2026-12-22', '2027-01-01', '2027-02-01'].map(dayEdge)).toEqual(['week', '', 'month', 'month'])
  })
})
