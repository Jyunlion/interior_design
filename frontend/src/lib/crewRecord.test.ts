import { describe, expect, it } from 'vitest'
import type { CrewCaseRecord, CrewJobRecord, CrewRecord, CrewTrack } from '../api/types.ts'
import { caseLine, crewGlance, jobDots, jobLine, jobMark, markCounts, recordTotal } from './crewRecord.ts'

const track = (more: Partial<CrewTrack> = {}): CrewTrack => ({ jobs: 5, kept: 5, asked: 0, reworks: 0, defects: 0, failedRechecks: 0, lastMemo: '', lastMemoCase: '', ...more })
const job = (more: Partial<CrewJobRecord> = {}): CrewJobRecord => ({ id: 1, trade: '水電', startsOn: '2026-12-01', endsOn: '2026-12-04', reported: true, dates: 'kept', rework: false, agreedPay: null, dayRate: null, workerDays: 0, memo: '', ...more })
const done = (more: Partial<CrewCaseRecord> = {}): CrewCaseRecord => ({ caseId: 1, caseName: '王宅', jobs: [job()], defects: 0, failedRechecks: 0, defectsShared: false, ...more })
const record = (more: Partial<CrewTrack>, cases: CrewCaseRecord[]): CrewRecord => ({ ...track(more), cases })

describe('crew record', () => {
  it('gives every visit one mark, newest first, and counts them', () => {
    expect([job(), job({ rework: true, dates: 'asked' }), job({ dates: 'asked' }), job({ dates: '' }), job({ dates: '', reported: false })].map(jobMark)).toEqual(['onTime', 'rework', 'moved', 'late', 'unknown'])
    const dots = jobDots(record({}, [done({ jobs: [job({ id: 3, startsOn: '2026-11-01' }), job({ id: 4, startsOn: '2026-12-20', rework: true })] }), done({ caseId: 2, jobs: [job({ id: 5 })] })]))
    expect(dots.map((dot) => [dot.job.id, dot.done.caseId, dot.mark])).toEqual([[4, 1, 'rework'], [5, 2, 'onTime'], [3, 1, 'onTime']])
    expect(markCounts(dots)).toEqual([{ mark: 'onTime', count: 2 }, { mark: 'rework', count: 1 }])
  })

  it('sums up the cases and the defects in one line', () => {
    expect(recordTotal(record({ jobs: 4, defects: 3, failedRechecks: 1 }, [done(), done()]))).toBe('合作 2 案，做過 4 次，缺失 3 項，1 項複驗沒過')
    expect(recordTotal(record({}, [done()]))).toBe('合作 1 案，做過 5 次')
  })

  it('describes each job and the agreed pay of the case', () => {
    expect(jobLine(job(), '2026-12-25')).toBe('水電・12/1（二）～12/4（五）・照日期做完')
    expect(jobLine(job({ dates: '', reported: false, endsOn: '2026-12-01' }), '2026-12-25')).toBe('水電・12/1（二）・沒回報完工')
    expect(jobLine(job({ dates: '' }), '2026-12-25')).toBe('水電・12/1（二）～12/4（五）・較晚回報完工')
    expect(caseLine(done({ defectsShared: true }))).toBe('同工種不只一位師傅，缺失分不出是誰的')
    const text = caseLine(done({ defects: 2, jobs: [job({ agreedPay: 60000, rework: true }), job({ agreedPay: 5000 }), job({ dayRate: 2800, workerDays: 5 })] }))
    expect(text.replaceAll('\u00a0', ' ')).toBe('缺失 2 項・補做 1 次・議定 NT$ 65,000、點工 5 工 NT$ 14,000')
    expect(caseLine(done())).toBe('')
  })

  it('shows one fact and the last private line in pickers', () => {
    expect(crewGlance(undefined)).toBe('')
    expect(crewGlance(track({ lastMemo: '會準時' }))).toBe('做過 5 次，都照日期做完・「會準時」')
    expect(crewGlance(track({ kept: 3, asked: 2 }))).toBe('做過 5 次，2 次請求改期')
    expect(crewGlance(track({ kept: 3 }))).toBe('做過 5 次')
    expect(crewGlance(track({ reworks: 1, defects: 4, failedRechecks: 2 }))).toBe('做過 5 次，2 項缺失複驗沒過')
  })
})
