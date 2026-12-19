import { describe, expect, it } from 'vitest'
import type { StopDays } from '../api/types.ts'
import { finishChangeSuggestion, stopDaysSinceLastChange, stopSummary } from './stopDays.ts'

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
})
