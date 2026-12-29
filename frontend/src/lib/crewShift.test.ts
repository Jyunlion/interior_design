import { describe, expect, it } from 'vitest'
import type { CaseCrewAssignment, FinishChange, ShiftedCrewVisit, ShiftNotice } from '../api/types.ts'
import { appointmentName, canShiftLater, crewsToTell, deliveryNowText, endWithSameLength, runsInto, tradeNowText, withCurrentVisits, workdaysLater } from './crewShift.ts'
import { crewShiftMessage } from './shiftMessages.ts'
import { clientKey, leftToTell, unfinishedNotices } from './shiftNotices.ts'

const today = '2026-12-21'
const calendar = { offWeekdays: [0], offDates: [{ date: '2026-12-25', reason: '行憲紀念日' }] }

function later(id: number, startsOn: string, patch: object = {}) {
  return { id, startsOn, endsOn: startsOn, doneAt: null, reschedule: null, ...patch }
}

function shifted(id: number, trade: string, crewName: string, startsOn: string, patch: Partial<ShiftedCrewVisit> = {}): ShiftedCrewVisit {
  return { id, caseId: 1, caseName: '王宅', trade, crewName, startsOn, endsOn: startsOn, confirmedAt: null, doneAt: null, shareToken: `t${id}`, movedFrom: { startsOn: '2026-12-22', endsOn: '2026-12-22' }, ...patch } as ShiftedCrewVisit
}

describe('when the rest can shift along', () => {
  const moved = { id: 1, startsOn: '2026-12-22', endsOn: '2026-12-24' }
  const longer = { startsOn: '2026-12-22', endsOn: '2026-12-26' }

  it('counts only the days the site works', () => {
    expect(workdaysLater(calendar, '2026-12-24', '2026-12-26')).toBe(1)
    expect(workdaysLater(calendar, '2026-12-24', '2026-12-25')).toBe(0)
    expect(workdaysLater(calendar, '2026-12-24', '2026-12-23')).toBe(0)
  })

  it('needs a later end and someone still to come', () => {
    const waiting = [later(2, '2026-12-28')]
    expect(canShiftLater(waiting, moved, longer, calendar, today)).toBe(true)
    expect(canShiftLater(waiting, moved, { ...longer, endsOn: '2026-12-25' }, calendar, today)).toBe(false)
    expect(canShiftLater(waiting, moved, { startsOn: '', endsOn: '' }, calendar, today)).toBe(false)
    expect(canShiftLater(waiting, moved, { startsOn: '2026-12-28', endsOn: '' }, calendar, today)).toBe(true)
    expect(canShiftLater([later(1, '2026-12-28')], moved, longer, calendar, today)).toBe(false)
    expect(canShiftLater([later(2, '2026-12-28', { doneAt: '2026-12-20T02:00:00Z' })], moved, longer, calendar, today)).toBe(false)
    expect(canShiftLater([later(2, '2026-12-28', { reschedule: {} })], moved, longer, calendar, today)).toBe(false)
    expect(canShiftLater([later(2, today)], { ...moved, startsOn: '2026-12-18' }, longer, calendar, today)).toBe(false)
  })
})

describe('what no longer fits', () => {
  const now = { trade: '木作', startsOn: '2026-12-28', endsOn: '2026-12-30', working: false }

  it('says why in one line', () => {
    expect(tradeNowText(now)).toBe('木作改到 12/28（一）才進場')
    expect(tradeNowText({ ...now, working: true })).toBe('那天木作還在施工，做到 12/30（三）')
    expect(deliveryNowText({ id: 1, item: '板材', vendor: '', expectedOn: '2026-12-22', daysEarly: 4, now })).toBe('木作改到 12/28（一）進場，早到 4 個工作天')
    expect(appointmentName({ id: 1, title: '看木作', startsOn: '2026-12-26', startsAt: '', now })).toBe('業主到場 12/26（六）：看木作')
  })
})

describe('who to tell', () => {
  it('joins the visits of one crew, and keeps nameless ones apart', () => {
    const crews = crewsToTell([shifted(3, '油漆', '', '2026-12-30'), shifted(2, '木作', '阿明', '2026-12-29'), shifted(1, '泥作', ' 阿明 ', '2026-12-24', { confirmedAt: '2026-12-21T02:00:00Z' }), shifted(4, '清潔', '', '2026-12-31')])
    expect(crews.map(({ who, visits, confirmed }) => [who, visits.map(({ id }) => id), confirmed])).toEqual([
      ['阿明', [1, 2], false],
      ['油漆師傅', [3], false],
      ['清潔師傅', [4], false],
    ])
  })

  it('writes one message with every new date and link', () => {
    const dateChange = { startsOn: '2026-12-22', endsOn: '2026-12-22', confirmed: false }
    expect(crewShiftMessage([shifted(1, '泥作', '阿明', '2026-12-24')])).toContain('/s/t1')
    const both = crewShiftMessage([shifted(1, '泥作', '阿明', '2026-12-24', { dateChange }), shifted(2, '木作', '阿明', '2026-12-29')])
    expect(both).toContain('「王宅」的進場日期改了')
    expect(both).toMatch(/・泥作.*12\/22（二）.*12\/24（四）.*\/s\/t1\n・木作.*12\/29（二）.*\/s\/t2/)
  })

  it('follows what happened since: gone and finished visits need no message', () => {
    const current = [{ ...shifted(1, '泥作', '阿明', '2026-12-28'), confirmedAt: '2026-12-21T02:00:00Z' }, { ...shifted(2, '木作', '阿華', '2026-12-29'), doneAt: '2026-12-21T02:00:00Z' }] as unknown as CaseCrewAssignment[]
    const visits = withCurrentVisits([shifted(1, '泥作', '阿明', '2026-12-24'), shifted(2, '木作', '阿華', '2026-12-29'), shifted(3, '油漆', '阿漆', '2026-12-30')], current)
    expect(visits.map(({ id, startsOn, confirmedAt }) => [id, startsOn, confirmedAt !== null])).toEqual([[1, '2026-12-28', true]])
  })
})

describe('who is left to tell', () => {
  const change = { toOn: '2027-01-10' } as FinishChange
  const notice = (caseId: number, patch: Partial<ShiftNotice> = {}): ShiftNotice => ({ caseId, caseName: '王宅', key: 'k', visits: [shifted(1, '泥作', '阿明', '2026-12-24')], finishChange: null, appointments: [], deliveries: [], sent: [], reason: '', ...patch })

  it('counts the client only when the finish date changed', () => {
    expect(leftToTell(notice(1))).toBe(1)
    expect(leftToTell(notice(1, { finishChange: change }))).toBe(2)
    expect(leftToTell(notice(1, { finishChange: change, sent: ['crew-阿明', clientKey] }))).toBe(0)
  })

  it('lists only the cases with someone left to tell', () => {
    const told = [notice(1), notice(2, { sent: ['crew-阿明'] }), notice(3, { visits: [] }), notice(4, { visits: [], finishChange: change })]
    expect(unfinishedNotices(told).map(({ caseId }) => caseId)).toEqual([1, 4])
    expect(unfinishedNotices(null)).toEqual([])
  })
})

describe('moving the first day of a visit', () => {
  it('keeps the working days it was planned for, and ignores a year that is still being typed', () => {
    const calendar = { offWeekdays: [0], offDates: [] }
    expect(endWithSameLength(calendar, { startsOn: '2026-12-29', endsOn: '2026-12-30' }, '2026-12-30')).toBe('2026-12-31')
    expect(endWithSameLength(calendar, { startsOn: '2026-12-29', endsOn: '2026-12-30' }, '2027-01-02')).toBe('2027-01-04')
    expect(endWithSameLength(calendar, { startsOn: '2026-12-29', endsOn: '2026-12-30' }, '0002-12-30')).toBe('2026-12-30')
    expect(endWithSameLength(calendar, { startsOn: '2026-12-29', endsOn: '' }, '2026-12-30')).toBe('')
  })

  it('names only the crews it newly runs into', () => {
    const at = (id: number, startsOn: string, doneAt: string | null = null) => ({ id, startsOn, doneAt })
    const moved = { id: 1, startsOn: '2026-12-29', endsOn: '2026-12-30' }
    const visits = [at(1, '2026-12-29'), at(2, '2026-12-30'), at(3, '2026-12-31'), at(4, '2027-01-02'), at(5, '2026-12-31', '2026-12-20T00:00:00Z')]
    expect(runsInto(visits, moved, { startsOn: '2026-12-30', endsOn: '2026-12-31' }).map(({ id }) => id)).toEqual([3])
  })
})
