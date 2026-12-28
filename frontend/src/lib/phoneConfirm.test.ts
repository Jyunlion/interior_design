import { describe, expect, it } from 'vitest'
import type { CrewAssignment, ScheduledCrew, WorkCalendar } from '../api/types.ts'
import { confirmedText, waitsForPhoneConfirm } from './phoneConfirm.ts'
import { workDaysOf } from './scheduleDrag.ts'
import { siteOverlapText } from './siteOverlap.ts'
import { visitTape } from './siteVisits.ts'

const visit = { id: 1, trade: '水電', crewName: '阿德', startsOn: '2026-12-14', endsOn: '2026-12-18', confirmedAt: null, doneAt: null, reschedule: null } as unknown as CrewAssignment
const calendar: WorkCalendar = { offWeekdays: [0], offDates: [] }
const covered = { ...visit, coveredDays: [{ date: '2026-12-16', reason: '別人代班' }] }

describe('phone confirmation', () => {
  it('is offered only while a crew is expected and has not answered', () => {
    expect(waitsForPhoneConfirm(visit, '2026-12-18')).toBe(true)
    expect(waitsForPhoneConfirm(visit, '2026-12-19')).toBe(false)
    expect(waitsForPhoneConfirm({ ...visit, crewName: '' }, '2026-12-14')).toBe(false)
    expect(waitsForPhoneConfirm({ ...visit, confirmedAt: '2026-12-10T00:00:00Z' }, '2026-12-14')).toBe(false)
    expect(waitsForPhoneConfirm({ ...visit, reschedule: {} as CrewAssignment['reschedule'] }, '2026-12-14')).toBe(false)
  })

  it('never reads as the answer of the crew itself', () => {
    expect(confirmedText(visit)).toBe('')
    expect(confirmedText({ confirmedAt: '2026-12-10T00:00:00Z', confirmedByPhone: true })).toBe('電話確認')
    expect(confirmedText({ confirmedAt: '2026-12-10T00:00:00Z' })).toBe('師傅已確認')
  })
})

describe('days somebody else covers', () => {
  it('do not count as working days of the first crew', () => {
    expect(visitTape(covered, calendar, '2026-12-17')).toEqual({ days: 4, gone: 3 })
    expect(workDaysOf(covered as ScheduledCrew, calendar, visit)).toBe(4)
  })

  it('do not put two crews on the site on one day', () => {
    const standIn = { ...visit, id: 2, trade: '泥作', startsOn: '2026-12-16', endsOn: '2026-12-16' }
    expect(siteOverlapText([covered], standIn, calendar)).toBe('')
    expect(siteOverlapText([visit], standIn, calendar)).toContain('水電')
  })
})
