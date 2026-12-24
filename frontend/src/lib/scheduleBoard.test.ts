import { describe, expect, it } from 'vitest'
import type { Appointment, OpenMaterialOrder, ScheduledCrew } from '../api/types.ts'
import { boardDates, boardRows, canExtend, canMove, crewClashes, daysText, extendedDates, movedDates } from './scheduleBoard.ts'

const today = '2026-12-21'
const dates = boardDates(today, 14)
const calendar = { offWeekdays: [0], offDates: [{ date: '2026-12-25', reason: '行憲紀念日' }] }

function crew(id: number, caseId: number, startsOn: string, endsOn: string, patch: Partial<ScheduledCrew> = {}): ScheduledCrew {
  return { id, caseId, caseName: `案${caseId}`, caseAddress: '', siteRules: '', trade: '水電', crewName: `師傅${id}`, crewPhone: '', startsOn, endsOn, note: '', confirmedAt: null, confirmedBy: '', doneAt: null, doneBy: '', doneNote: '', unfinished: [], photoIds: [], reschedule: null, agreedPay: null, sundayWork: false, claimedPay: 0, ...patch }
}

function rowsOf(crews: ScheduledCrew[], appointments: Appointment[] = []) {
  return boardRows({ from: today, today, days: 14, sites: [{ caseId: 9, caseName: '空案', workCalendar: calendar }], crews, appointments, clashes: crewClashes(crews, dates, today) })
}

const offDays = [{ date: '2026-12-25', reason: '行憲紀念日' }, { date: '2026-12-27', reason: '週日' }]

describe('crewClashes', () => {
  it('finds the same person on two sites by name or directory contact, only on days both work', () => {
    const insurance = { contactId: 3, expiresOn: '', note: '', phone: '' }
    const crews = [
      crew(1, 1, '2026-12-24', '2026-12-28', { crewName: '阿明', offDays, insurance }),
      crew(2, 2, '2026-12-24', '2026-12-28', { crewName: '明哥', insurance }),
      crew(3, 3, '2026-12-28', '2026-12-28', { crewName: ' 阿明 ' }),
    ]
    const clashes = crewClashes(crews, dates, today)
    expect(clashes.map(({ who, days, crews: booked }) => [who, daysText(days), booked.map(({ id }) => id)])).toEqual([
      ['阿明／明哥', '12/24（四）、12/26（六）', [1, 2]],
      ['阿明／明哥', '12/28（一）', [1, 2, 3]],
    ])
  })

  it('ignores past days, finished visits, nameless crews and two visits on the same site', () => {
    const named = { crewName: '阿明' }
    expect(crewClashes([crew(1, 1, '2026-12-19', '2026-12-20', named), crew(2, 2, '2026-12-19', '2026-12-20', named)], boardDates('2026-12-14', 14), today)).toEqual([])
    expect(crewClashes([crew(1, 1, today, today, { ...named, doneAt: '2026-12-21T03:00:00Z' }), crew(2, 2, today, today, named)], dates, today)).toEqual([])
    expect(crewClashes([crew(1, 1, today, today, { crewName: '' }), crew(2, 2, today, today, { crewName: '' })], dates, today)).toEqual([])
    expect(crewClashes([crew(1, 1, today, today, named), crew(2, 1, today, today, named)], dates, today)).toEqual([])
  })
})

describe('boardRows', () => {
  it('stacks visits that share days and clips what runs beyond the two weeks', () => {
    const [row, empty] = rowsOf([crew(1, 1, '2026-12-19', '2026-12-23'), crew(2, 1, '2026-12-22', '2026-12-22'), crew(3, 1, '2026-12-24', '2027-01-08')])
    expect(row.visits.map(({ start, span, lane, startsEarlier, endsLater }) => [start, span, lane, startsEarlier, endsLater])).toEqual([
      [0, 3, 0, true, false],
      [1, 1, 1, false, false],
      [3, 11, 0, false, true],
    ])
    expect(row.lanes).toBe(2)
    expect(row.days.some(({ free }) => free)).toBe(false)
    expect(empty.name).toBe('空案')
    expect(empty.days.filter(({ free }) => !free).map(({ off }) => off)).toEqual(['行憲紀念日', '週日', '週日'])
  })

  it('ends a finished visit on the day it was reported and leaves off days out of the ends', () => {
    const [row] = rowsOf([crew(1, 1, today, '2026-12-30', { doneAt: '2026-12-23T02:00:00Z' }), crew(2, 1, '2026-12-25', '2026-12-27', { offDays })])
    expect(row.visits.map(({ start, span }) => [start, span])).toEqual([[0, 3], [5, 1]])
    expect(rowsOf([crew(1, 1, '2026-12-18', '2026-12-30', { doneAt: '2026-12-19T02:00:00Z' })])[1].visits).toEqual([])
  })

  it('puts client visits on their site and new clients on a row of their own', () => {
    const visit = { id: 5, caseId: 9, caseName: '空案', startsOn: '2026-12-22', startsAt: '10:00', title: '選材', place: '', note: '', agreed: true, reply: null, createdAt: '' }
    const rows = rowsOf([], [visit, { ...visit, id: 6, caseId: 0, caseName: '', intakeId: 4 }])
    expect(rows.map(({ name, meetings }) => [name, meetings.map(({ start }) => start)])).toEqual([['空案', [1]], ['新客見面', [1]]])
    expect(rows[0].days[1].free).toBe(true)
    expect(rows[1].days.some(({ free }) => free)).toBe(false)
  })
})

describe('the order of the sites', () => {
  it('follows the cases, not who works first in the days shown', () => {
    const crews = [crew(1, 1, '2027-01-02', '2027-01-02'), crew(2, 12, today, today)]
    const order = (from: string) => boardRows({ from, today, days: 14, sites: [{ caseId: 9, caseName: '空案', workCalendar: calendar }], crews, appointments: [], clashes: [] }).map(({ caseId }) => caseId)
    expect(order(today)).toEqual([1, 9, 12])
    expect(order('2027-01-01')).toEqual([1, 9, 12])
    expect(boardRows({ from: today, today, days: 14, sites: [], crews: [{ ...crews[0], startsOn: today }, crews[1]], appointments: [], clashes: [] }).map(({ caseId }) => caseId)).toEqual([1, 12])
  })

  it('marks a signed case nobody is booked for', () => {
    const sites = [{ caseId: 9, caseName: '空案', workCalendar: calendar, unbooked: true }]
    expect(boardRows({ from: today, today, days: 14, sites, crews: [crew(1, 1, today, today)], appointments: [], clashes: [] }).map(({ unbooked }) => unbooked)).toEqual([false, true])
  })
})

describe('movedDates', () => {
  it('counts working days and keeps the number of days the crew works', () => {
    const visit = crew(1, 1, '2026-12-23', '2026-12-24')
    expect(movedDates(visit, calendar, 0)).toEqual({ startsOn: '2026-12-23', endsOn: '2026-12-24' })
    expect(movedDates(visit, calendar, 2)).toEqual({ startsOn: '2026-12-26', endsOn: '2026-12-28' })
    expect(movedDates(crew(1, 1, '2026-12-28', '2026-12-28'), calendar, -2)).toEqual({ startsOn: '2026-12-24', endsOn: '2026-12-24' })
    expect(movedDates(visit, undefined, -1)).toEqual({ startsOn: '2026-12-22', endsOn: '2026-12-23' })
  })

  it('is offered only before the crew has started, finished or asked for other dates', () => {
    const reschedule = { startsOn: '2026-12-28', endsOn: '2026-12-28', reason: '其他', by: '阿明', requestedAt: '2026-12-21T00:00:00Z' }
    expect(canMove(crew(1, 1, today, today), today)).toBe(true)
    expect(canMove(crew(1, 1, '2026-12-20', '2026-12-23'), today)).toBe(false)
    expect(canMove(crew(1, 1, today, today, { doneAt: '2026-12-21T03:00:00Z' }), today)).toBe(false)
    expect(canMove(crew(1, 1, today, today, { reschedule }), today)).toBe(false)
  })
})

describe('deliveries on the board', () => {
  const order = (id: number, caseId: number, expectedOn: string) => ({ id, caseId, caseName: `案${caseId}`, item: `材料${id}`, expectedOn, warnings: [] }) as unknown as OpenMaterialOrder

  it('puts what arrives the same day at one site in one mark beside the crews, and ignores other days', () => {
    const crews = [crew(1, 1, '2026-12-22', '2026-12-24')]
    const deliveries = [order(1, 1, '2026-12-23'), order(2, 1, '2026-12-23'), order(3, 1, '2027-02-01'), order(4, 2, '2026-12-28'), order(5, 3, '')]
    const rows = boardRows({ from: today, today, days: 14, sites: [], crews, appointments: [], deliveries, clashes: [] })
    expect(rows.map(({ name, lanes, deliveries: arrivals }) => [name, lanes, arrivals.map(({ start, lane, orders }) => [start, lane, orders.map(({ id }) => id)])])).toEqual([
      ['案1', 2, [[2, 1, [1, 2]]]],
      ['案2', 1, [[7, 0, [4]]]],
    ])
  })
})

describe('a visit under way', () => {
  it('only changes its last day, over the days the site rests', () => {
    const under = crew(1, 1, '2026-12-19', '2026-12-24')
    expect(canExtend(under, today)).toBe(true)
    expect(canMove(under, today)).toBe(false)
    expect(extendedDates(under, calendar, 1)).toEqual({ startsOn: '2026-12-19', endsOn: '2026-12-26' })
    expect(extendedDates(under, calendar, 2)).toEqual({ startsOn: '2026-12-19', endsOn: '2026-12-28' })
    expect(extendedDates(under, calendar, -1)).toEqual({ startsOn: '2026-12-19', endsOn: '2026-12-23' })
  })

  it('is not extended once done, or while the crew waits for an answer about new dates', () => {
    expect(canExtend(crew(1, 1, '2026-12-19', '2026-12-24', { doneAt: '2026-12-20T02:00:00Z' }), today)).toBe(false)
    expect(canExtend(crew(1, 1, '2026-12-19', '2026-12-24', { reschedule: { startsOn: '2026-12-22', endsOn: '2026-12-24' } as ScheduledCrew['reschedule'] }), today)).toBe(false)
    expect(canExtend(crew(1, 1, '2026-12-15', '2026-12-18'), today)).toBe(false)
  })
})
