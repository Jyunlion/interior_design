import { describe, expect, it } from 'vitest'
import type { Appointment, CrewAssignment } from '../api/types.ts'
import { guessCase, quickCases, rememberCases, rememberedCases } from './quickCases.ts'

const day = '2026-12-24'
const cases = [
  { id: 1, name: '大安陳宅' },
  { id: 2, name: '信義林宅' },
  { id: 3, name: '板橋王宅' },
]
const visit = (caseId: number, startsAt: string, more: Partial<Appointment> = {}) => ({ id: caseId, caseId, startsAt, title: '量尺寸', ...more }) as Appointment
const crew = (caseId: number, startsOn: string, endsOn: string) => ({ id: caseId, caseId, trade: '木作', startsOn, endsOn, doneAt: null }) as CrewAssignment

describe('the case a quick record goes to', () => {
  it('lists today first, visits by time and then crews, and says why', () => {
    expect(quickCases(cases, [visit(3, '14:00')], [crew(2, '2026-12-20', '2026-12-26')], day)).toEqual([
      { id: 3, name: '板橋王宅', today: '今天 14:00 量尺寸' },
      { id: 2, name: '信義林宅', today: '今天有木作' },
      { id: 1, name: '大安陳宅', today: '' },
    ])
  })

  it('ignores leads, other days and cases that are no longer listed', () => {
    const listed = quickCases(cases, [visit(0, '10:00', { intakeId: 9 }), visit(8, '10:00')], [crew(2, '2026-12-25', '2026-12-26')], day)
    expect(listed.map((c) => c.today)).toEqual(['', '', ''])
  })

  it('guesses the last used case when it is on today, then any case of today, then the last used', () => {
    const today = quickCases(cases, [visit(3, '14:00'), visit(2, '16:00')], [], day)
    expect(guessCase(today, 2)?.id).toBe(2)
    expect(guessCase(today, 1)?.id).toBe(3)
    const quiet = quickCases(cases, [], [], day)
    expect(guessCase(quiet, 3)?.id).toBe(3)
    expect(guessCase(quiet, 99)?.id).toBe(1)
    expect(guessCase([], 1)).toBeUndefined()
  })

  it('remembers names for a day without signal, but forgets yesterday’s plan', () => {
    rememberCases(day, [{ id: 3, name: '板橋王宅', today: '今天有木作' }])
    expect(rememberedCases(day)).toEqual({ fromToday: true, cases: [{ id: 3, name: '板橋王宅', today: '今天有木作' }] })
    expect(rememberedCases('2026-12-25')).toEqual({ fromToday: false, cases: [{ id: 3, name: '板橋王宅', today: '' }] })
  })
})
