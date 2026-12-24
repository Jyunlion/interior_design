import { describe, expect, it } from 'vitest'
import type { FinishChange, ProgressStage } from '../api/types.ts'
import { finishCountdown, scheduleNews, type HomeProgress } from './homeProgress.ts'
import { suggestedHomeTitle } from './homeTitle.ts'

const today = '2026-12-24'
const working = { phase: 'working', current: [], next: [], percent: 30 } as unknown as ProgressStage
const home = (patch: Partial<HomeProgress> = {}): HomeProgress => ({ stage: working, schedule: [{ trade: '木作', startsOn: '2026-12-28', endsOn: '2027-01-10' }], finishChanges: [], finishOn: '2027-03-12', ...patch })
const change = (patch: Partial<FinishChange> = {}): FinishChange => ({ id: 1, caseId: 1, fromOn: '2027-03-05', toOn: '2027-03-12', reason: '', changedAt: '2026-12-20T03:00:00Z', ...patch })

describe('finishCountdown', () => {
  it('counts the days left and says so on the day', () => {
    expect(finishCountdown(home(), today)).toBe('離預計完工還有 78 天')
    expect(finishCountdown(home({ schedule: [], finishOn: today }), today)).toBe('預計今天完工')
  })

  it('says nothing when the day is unknown, past, in doubt or no longer matters', () => {
    expect(finishCountdown(home({ finishOn: '' }), today)).toBe('')
    expect(finishCountdown(home({ finishOn: '2026-12-23' }), today)).toBe('')
    expect(finishCountdown(home({ finishOn: '2027-01-08' }), today)).toBe('')
    expect(finishCountdown(home({ acceptedAt: '2026-12-01T00:00:00Z' }), today)).toBe('')
    expect(finishCountdown(home({ stage: { ...working, phase: 'finished' } }), today)).toBe('')
  })
})

describe('scheduleNews', () => {
  it('names the new and the old finish date for two weeks', () => {
    expect(scheduleNews(home({ finishChanges: [change()], shiftedOn: today }), today)).toBe('預計完工日改到 3/12（五），原本 3/5（五）')
    expect(scheduleNews(home({ finishChanges: [change({ fromOn: '2027-03-20' })] }), today)).toBe('預計完工日提前到 3/12（五），原本 3/20（六）')
    expect(scheduleNews(home({ finishChanges: [change({ changedAt: '2026-12-01T03:00:00Z' })] }), today)).toBe('')
  })

  it('says whether a moved schedule changes the finish date', () => {
    expect(scheduleNews(home({ shiftedOn: today }), today)).toBe('工班日期有調整，完工日不變')
    expect(scheduleNews(home({ shiftedOn: today, finishOn: '2027-01-08' }), today)).toBe('工班日期有調整，完工日設計師會再跟您確認')
    expect(scheduleNews(home({ shiftedOn: today, finishOn: '' }), today)).toBe('工班日期有調整')
    expect(scheduleNews(home({ shiftedOn: today, acceptedAt: today }), today)).toBe('')
    expect(scheduleNews(home(), today)).toBe('')
  })
})

describe('suggestedHomeTitle', () => {
  it('builds on the client name without the designer notes behind it', () => {
    expect(suggestedHomeTitle(' 王先生 ')).toBe('王先生的家')
    expect(suggestedHomeTitle('王先生（介紹人：林太太）')).toBe('王先生的家')
    expect(suggestedHomeTitle('林宅')).toBe('林宅')
    expect(suggestedHomeTitle('')).toBe('')
    expect(suggestedHomeTitle('（待補）')).toBe('')
  })
})
