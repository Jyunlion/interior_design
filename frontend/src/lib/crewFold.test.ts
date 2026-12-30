import { describe, expect, it } from 'vitest'
import type { CaseCrewAssignment, CrewReadiness } from '../api/types.ts'
import { crewFold } from './crewFold.ts'
import { withoutRepeatedGaps } from './readinessGaps.ts'

const today = '2026-12-22'
const base = { id: 1, trade: '木作', crewName: '阿華', crewPhone: '', startsOn: '2026-12-10', endsOn: '2026-12-15', doneAt: null, unfinished: [], reschedule: null, nextTrade: null, agreedPay: null, dayRate: null, claimedPay: 0, photoIds: [] } as unknown as CaseCrewAssignment
const done = { ...base, doneAt: '2026-12-15T08:00:00Z', doneConfirmedAt: '2026-12-16T08:00:00Z' }
const later = { ...base, startsOn: '2026-12-30', endsOn: '2027-01-03' }
const gaps = (count: number) => ({ assignmentId: 1, trade: '木作', startsOn: '2026-12-30', gaps: Array.from({ length: count }, (_, id) => ({ kind: 'drawing', id })) }) as unknown as CrewReadiness

const list = (length: number) => Array.from({ length }, (_, index) => ({ ...base, id: index + 100 }))

describe('crewFold', () => {
  it('folds a crew whose work is confirmed, saying when pay is still open', () => {
    const paid = { ...done, agreedPay: 60000, claimedPay: 60000 }
    expect(crewFold(paid, list(1), today)).toEqual({ kind: 'done', note: '✓ 已確認完工' })
    expect(crewFold({ ...paid, photoIds: [3, 4] }, list(1), today)?.note).toBe('✓ 已確認完工・2 張照片')
    expect(crewFold(done, list(1), today)?.note).toBe('✓ 已確認完工・還沒講好工錢')
    expect(crewFold({ ...done, directPay: 20000 }, list(1), today)?.note).toBe('✓ 已確認完工')
    expect(crewFold({ ...done, agreedPay: 60000, claimedPay: 20000 }, list(1), today)?.note).toBe('✓ 已確認完工・工錢還沒記完')
  })

  it.each([
    ['done but not confirmed yet', { doneConfirmedAt: null }],
    ['asked to redo something', { doneConfirmedAt: null, rework: { requestedAt: '2026-12-16T08:00:00Z', doneAt: null } }],
    ['with work left over', { unfinished: [{ key: 'a', name: '踢腳板', changeOrderNumber: 0 }] }],
    ['with photos missing', { photoItems: [{ id: 1, name: '管線', photoIds: [], waived: false }] }],
    ['whose content changed after it was done', { doneChange: {} }],
  ])('keeps a crew open that is %s', (_, extra) => {
    expect(crewFold({ ...done, ...extra } as unknown as CaseCrewAssignment, list(9), today)).toBeNull()
  })

  it('keeps only the last finished crew open until the trade after it has started', () => {
    const nextTrade = { assignmentId: 9, startsOn: '2026-12-24' }
    const first = { ...done, id: 1, nextTrade } as unknown as CaseCrewAssignment
    const last = { ...done, id: 2, endsOn: '2026-12-18', nextTrade } as unknown as CaseCrewAssignment
    expect(crewFold(first, [first, last], today)?.kind).toBe('done')
    expect(crewFold(last, [first, last], today)).toBeNull()
    const started = { ...last, nextTrade: { ...nextTrade, startsOn: '2026-12-21' } } as unknown as CaseCrewAssignment
    expect(crewFold(started, [started], today)?.kind).toBe('done')
  })

  it('folds crews on site or still to come once the list is long, saying what they still wait for', () => {
    expect(crewFold(later, list(4), today, gaps(3))).toEqual({ kind: 'ahead', note: '缺 3 項' })
    expect(crewFold({ ...later, confirmedAt: '2026-12-20T08:00:00Z' }, list(4), today)).toEqual({ kind: 'ahead', note: '' })
    expect(crewFold(later, list(4), today, { ...gaps(1), gaps: [{ kind: 'crew' }] })?.note).toBe('')
    expect(crewFold(later, list(3), today)).toBeNull()
    expect(crewFold({ ...later, reschedule: { startsOn: '2027-01-05' } } as unknown as CaseCrewAssignment, list(9), today)).toBeNull()
  })

  it('folds today’s crew and a late one too', () => {
    expect(crewFold({ ...base, startsOn: today, endsOn: today }, list(9), today)).toEqual({ kind: 'ahead', note: '' })
    expect(crewFold(base, list(9), today)?.kind).toBe('ahead')
    expect(crewFold(base, list(3), today)).toBeNull()
  })
})

describe('withoutRepeatedGaps', () => {
  it('names each site issue once, at the first crew it holds up, and drops a crew with nothing else missing', () => {
    const issue = (id: number) => ({ kind: 'issue' as const, id, names: ['漏水'] })
    const crew = (assignmentId: number, startsOn: string, list: CrewReadiness['gaps']) => ({ assignmentId, trade: '', startsOn, gaps: list }) as CrewReadiness
    const told = withoutRepeatedGaps([
      crew(3, '2027-01-09', [issue(1), issue(2), { kind: 'crew' }]),
      crew(2, '2027-01-05', [issue(1)]),
      crew(4, '2027-01-12', [issue(1)]),
    ])
    expect(told.map(({ assignmentId, gaps: left }) => [assignmentId, left.map(({ kind, id }) => id ?? kind)])).toEqual([[2, [1]], [3, [2, 'crew']]])
  })

  it('names a trade that is late, a missing photo and an unsigned drawing once, but keeps what each crew has to see itself', () => {
    const gaps = [{ kind: 'unreported', id: 1 }, { kind: 'rework', id: 1 }, { kind: 'photos', id: 1 }, { kind: 'drawing', id: 1 }, { kind: 'drawing_update', id: 1 }, { kind: 'crew' }] as CrewReadiness['gaps']
    const crew = (assignmentId: number, startsOn: string) => ({ assignmentId, trade: '', startsOn, gaps }) as CrewReadiness
    const [first, second] = withoutRepeatedGaps([crew(1, '2027-01-05'), crew(2, '2027-01-09')])
    expect(first.gaps).toHaveLength(6)
    expect(second.gaps.map(({ kind }) => kind)).toEqual(['drawing_update', 'crew'])
  })
})
