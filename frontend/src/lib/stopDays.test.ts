import { describe, expect, it } from 'vitest'
import type { CrewAssignment, StopDays } from '../api/types.ts'
import {
  finishChangeSuggestion,
  isAutoStopSummary,
  laborReportsOn,
  laborReportsText,
  stopAdjustment,
  stopDaysFromLogs,
  stopDaysSinceLastChange,
  stopSplitText,
  stopSummary,
} from './stopDays.ts'

const stops: StopDays = {
  days: [
    { date: '2026-11-02', reason: 'material' },
    { date: '2026-11-20', reason: 'client_change' },
    { date: '2026-11-21', reason: 'weather' },
    { date: '2026-11-22', reason: 'weather' },
    { date: '2026-11-25', reason: 'client_change' },
    { date: '2026-11-26', reason: 'weather' },
  ],
  lastChangeOn: '',
}

describe('stop days', () => {
  it('summarises every stop day by reason in a fixed order', () => {
    expect(stopSummary(stops.days)).toBe('停工 6 天：天候 3、業主變更 2、缺料 1')
    expect(stopSummary([])).toBe('')
  })

  it('suggests a finish change reason from stops after the last adjustment', () => {
    expect(finishChangeSuggestion({ ...stops, lastChangeOn: '2026-11-02' })).toBe('停工 5 天（天候 3、業主變更 2）')
    expect(finishChangeSuggestion(stops)).toBe('停工 6 天（天候 3、業主變更 2、缺料 1）')
    expect(finishChangeSuggestion({ ...stops, lastChangeOn: '2026-11-26' })).toBe('')
  })

  it('treats a stop on the adjustment day as already covered', () => {
    expect(stopDaysSinceLastChange({ ...stops, lastChangeOn: '2026-11-25' })).toEqual([{ date: '2026-11-26', reason: 'weather' }])
  })

  it('splits stop days into those covered by the last adjustment and new ones', () => {
    expect(stopSplitText({ ...stops, lastChangeOn: '2026-11-21' })).toBe('已計入上次調整 3 天／之後新增 3 天')
    expect(stopSplitText({ ...stops, lastChangeOn: '2026-11-26' })).toBe('已計入上次調整 6 天／之後新增 0 天')
    expect(stopSplitText(stops)).toBe('')
  })

  it('suggests pushing the finish date by the new stop days', () => {
    expect(stopAdjustment({ ...stops, lastChangeOn: '2026-11-22' }, '2027-01-30')).toEqual({ days: 2, finishOn: '2027-02-01', reason: '停工 2 天（天候 1、業主變更 1）' })
    expect(stopAdjustment({ ...stops, lastChangeOn: '2026-11-26' }, '2027-01-30')).toBeNull()
    const calendar = { offWeekdays: [0], offDates: [{ date: '2027-02-01', reason: '不施工日' }] }
    expect(stopAdjustment({ ...stops, lastChangeOn: '2026-11-22' }, '2027-01-30', calendar)?.finishOn).toBe('2027-02-03')
    expect(stopAdjustment(stops, '')).toBeNull()
  })

  it('recognises the auto-filled stop summary only when it is untouched', () => {
    expect(isAutoStopSummary({ summary: '今日停工（缺料）', stopReason: 'material' })).toBe(true)
    expect(isAutoStopSummary({ summary: '停工（缺料）', stopReason: 'material' })).toBe(true)
    expect(isAutoStopSummary({ summary: '今日停工（缺料），等磁磚', stopReason: 'material' })).toBe(false)
    expect(isAutoStopSummary({ summary: '今日停工（缺料）', stopReason: '' })).toBe(false)
  })

  it('counts a day once from logs and keeps the higher priority reason', () => {
    const logs = [
      { logDate: '2026-12-09', stopReason: 'other' as const },
      { logDate: '2026-12-08', stopReason: 'material' as const },
      { logDate: '2026-12-09', stopReason: 'weather' as const },
      { logDate: '2026-12-10', stopReason: '' as const },
    ]
    expect(stopDaysFromLogs(logs)).toEqual([
      { date: '2026-12-08', reason: 'material' },
      { date: '2026-12-09', reason: 'weather' },
    ])
  })

  it('lists crews that reported workers on a day', () => {
    const labor = (workOn: string, workers: number) => ({ workOn, workers, note: '', reportedBy: '王師傅', reportedAt: '', correctedAt: null })
    const schedule = [
      { trade: '泥作', laborDays: [labor('2026-12-08', 2), labor('2026-12-09', 1)] },
      { trade: '水電', laborDays: [labor('2026-12-08', 0)] },
      { trade: '木作' },
    ] as CrewAssignment[]
    const reports = laborReportsOn(schedule, '2026-12-08')
    expect(reports).toEqual([{ trade: '泥作', workers: 2 }])
    expect(laborReportsText(reports)).toBe('泥作 2 人')
    expect(laborReportsOn(schedule, '2026-12-10')).toEqual([])
  })
})
