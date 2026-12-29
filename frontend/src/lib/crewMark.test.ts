import { describe, expect, it } from 'vitest'
import type { CrewReadiness, ReadinessGap } from '../api/types.ts'
import { crewMark } from './crewMark.ts'

const today = '2026-12-22'
const coming = { endsOn: '2027-01-03', confirmedAt: null, confirmedByPhone: false }
const waitsFor = (...gaps: ReadinessGap[]) => ({ assignmentId: 1, trade: '', startsOn: '2026-12-30', gaps }) as unknown as CrewReadiness

describe('crewMark', () => {
  it.each([
    ['late before anything else', { ...coming, endsOn: '2026-12-20' }, '改了日期', waitsFor({ kind: 'crew' }), 'late', '沒回報完工'],
    ['nobody asked yet, even with changes', coming, '改了日期', waitsFor({ kind: 'crew' }), 'ask', '還沒請'],
    ['changes nobody read before the missing confirmation', coming, '改了日期', waitsFor({ kind: 'crew', sent: true }), 'news', '沒看改動'],
    ['asked and waiting', coming, '', waitsFor({ kind: 'crew', sent: true }), 'wait', '等確認'],
    ['confirmed on the link', { ...coming, confirmedAt: '2026-12-20T08:00:00Z' }, '', undefined, 'ok', '已確認'],
    ['confirmed on the phone', { ...coming, confirmedAt: '2026-12-20T08:00:00Z', confirmedByPhone: true }, '', undefined, 'ok', '電話確認'],
  ])('shows one state: %s', (_, crew, unseen, waits, tone, text) => {
    expect(crewMark(crew, today, unseen, waits as CrewReadiness | undefined)).toEqual({ tone, text })
  })

  it('stays away when nothing is known', () => {
    expect(crewMark(coming, today, '')).toBeNull()
  })
})
