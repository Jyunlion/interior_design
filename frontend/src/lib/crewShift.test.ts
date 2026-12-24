import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CaseCrewAssignment, FinishChange, ShiftedCrewVisit } from '../api/types.ts'
import { appointmentName, canShiftLater, crewsToTell, deliveryNowText, tradeNowText, withCurrentVisits, workdaysLater } from './crewShift.ts'
import { crewShiftMessage } from './shiftMessages.ts'
import { clientKey, forgetShiftNotice, keepShiftNotice, keptShiftNotices, leftToTell, type ShiftNotice } from './shiftNotices.ts'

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
    expect(crewShiftMessage([shifted(1, '泥作', '阿明', '2026-12-24')])).toContain('/s/t1')
    const both = crewShiftMessage([shifted(1, '泥作', '阿明', '2026-12-24'), shifted(2, '木作', '阿明', '2026-12-29')])
    expect(both).toContain('「王宅」的進場日期改了')
    expect(both).toMatch(/・泥作.*12\/22（二）.*12\/24（四）.*\/s\/t1\n・木作.*12\/29（二）.*\/s\/t2/)
  })

  it('follows what happened since: gone and finished visits need no message', () => {
    const current = [{ ...shifted(1, '泥作', '阿明', '2026-12-28'), confirmedAt: '2026-12-21T02:00:00Z' }, { ...shifted(2, '木作', '阿華', '2026-12-29'), doneAt: '2026-12-21T02:00:00Z' }] as unknown as CaseCrewAssignment[]
    const visits = withCurrentVisits([shifted(1, '泥作', '阿明', '2026-12-24'), shifted(2, '木作', '阿華', '2026-12-29'), shifted(3, '油漆', '阿漆', '2026-12-30')], current)
    expect(visits.map(({ id, startsOn, confirmedAt }) => [id, startsOn, confirmedAt !== null])).toEqual([[1, '2026-12-28', true]])
  })
})

describe('kept notices', () => {
  const change = { toOn: '2027-01-10' } as FinishChange
  const notice = (caseId: number, patch: Partial<ShiftNotice> = {}): ShiftNotice => ({ caseId, caseName: '王宅', key: 'k', savedAt: Date.now(), visits: [shifted(1, '泥作', '阿明', '2026-12-24')], finishChange: null, appointments: [], deliveries: [], sent: [], ...patch })

  afterEach(() => {
    localStorage.clear()
    vi.useRealTimers()
  })

  it('counts the client only when the finish date changed', () => {
    expect(leftToTell(notice(1))).toBe(1)
    expect(leftToTell(notice(1, { finishChange: change }))).toBe(2)
    expect(leftToTell(notice(1, { finishChange: change, sent: ['crew-阿明', clientKey] }))).toBe(0)
  })

  it('come back per case until told, dismissed or a week old', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-21T02:00:00Z'))
    keepShiftNotice(notice(1))
    keepShiftNotice(notice(12))
    keepShiftNotice(notice(3, { sent: ['crew-阿明'] }))
    expect(keptShiftNotices().map(({ caseId }) => caseId).sort()).toEqual([1, 12])
    expect(keptShiftNotices(1).map(({ caseId }) => caseId)).toEqual([1])
    forgetShiftNotice(1)
    expect(keptShiftNotices(1)).toEqual([])
    vi.setSystemTime(new Date('2026-12-28T03:00:00Z'))
    expect(keptShiftNotices()).toEqual([])
  })

  it('ignores a broken entry', () => {
    localStorage.setItem('crewShift:9', '{"visits":1}')
    expect(keptShiftNotices()).toEqual([])
  })
})
