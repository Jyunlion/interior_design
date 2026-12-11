import { describe, expect, it } from 'vitest'
import type { Crew, CrewAssignment, CrewAssignmentInput } from '../api/types.ts'
import { bookingConflicts, bookingRange, conflictNotice, crewAutofill, crewOptions, findCrew, knownTrades, rescheduleConflictNotice } from './crews.ts'

const crews: Crew[] = [
  { name: '阿明', trade: '水電', phone: '0912-345-678', lastSeen: '2026-12-11' },
  { name: '陳師傅', trade: '泥作', phone: '', lastSeen: '2026-12-01' },
  { name: '阿明', trade: '冷氣', phone: '0912-000-111', lastSeen: '2026-10-01' },
]

const blank: CrewAssignmentInput = { trade: '', crewName: '', crewPhone: '', startsOn: '2026-12-20', endsOn: '', note: '' }

describe('crews', () => {
  it('prefers the crew of the typed trade', () => {
    expect(findCrew(crews, ' 阿明 ', '冷氣')?.phone).toBe('0912-000-111')
    expect(findCrew(crews, '阿明', '')?.trade).toBe('水電')
    expect(findCrew(crews, '小王', '')).toBeUndefined()
    expect(findCrew(crews, '', '')).toBeUndefined()
  })

  it('fills only empty trade and phone', () => {
    expect(crewAutofill(crews, blank, '阿明')).toEqual({ crewName: '阿明', trade: '水電', crewPhone: '0912-345-678' })
    expect(crewAutofill(crews, { ...blank, trade: '冷氣', crewPhone: '02-1234' }, '阿明')).toEqual({ crewName: '阿明' })
    expect(crewAutofill(crews, blank, '陳師傅')).toEqual({ crewName: '陳師傅', trade: '泥作' })
    expect(crewAutofill(crews, blank, '阿')).toEqual({ crewName: '阿' })
  })

  it('lists crews of the typed trade first', () => {
    expect(crewOptions(crews, '泥作').map((crew) => crew.name)).toEqual(['陳師傅', '阿明', '阿明'])
    expect(knownTrades(crews)).toEqual(['水電', '泥作', '冷氣'])
  })

  it('finds the same crew booked on overlapping days', () => {
    const base = { trade: '水電', crewPhone: '', note: '', caseId: 2, caseAddress: '', siteRules: '', confirmedAt: null, confirmedBy: '', doneAt: null, doneBy: '', doneNote: '', photoIds: [], reschedule: null }
    const booked: CrewAssignment[] = [
      { ...base, id: 1, caseName: '林辦公室', crewName: '阿明', startsOn: '2026-12-11', endsOn: '2026-12-13' },
      { ...base, id: 2, caseName: '王宅', crewName: '阿明', startsOn: '2026-12-14', endsOn: '2026-12-14' },
      { ...base, id: 3, caseName: '林辦公室', crewName: '陳師傅', startsOn: '2026-12-12', endsOn: '2026-12-12' },
    ]
    expect(bookingConflicts(booked, { crewName: ' 阿明', startsOn: '2026-12-13', endsOn: '' }).map((a) => a.id)).toEqual([1])
    expect(bookingConflicts(booked, { crewName: '阿明', startsOn: '2026-12-12', endsOn: '2026-12-20' }, 2).map((a) => a.id)).toEqual([1])
    expect(bookingConflicts(booked, { crewName: '', startsOn: '2026-12-12', endsOn: '' })).toEqual([])
    expect(bookingRange({ crewName: '阿明', startsOn: '2026-12-12', endsOn: '2026-12-01' })).toEqual({ from: '2026-12-12', to: '2026-12-12' })
    expect(conflictNotice('阿明', [booked[0]])).toBe('阿明這段時間也排在：林辦公室 12/11（五）～12/13（日）。確定師傅排得過來再送出。')
    expect(rescheduleConflictNotice(' 阿明', [booked[0], booked[1]])).toBe('撞期：阿明新日期也排在 林辦公室 12/11（五）～12/13（日）、王宅 12/14（一）。先跟師傅確認排得過來再採用。')
  })
})
