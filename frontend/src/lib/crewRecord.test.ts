import { describe, expect, it } from 'vitest'
import type { CrewCaseRecord, CrewContact, CrewJobRecord, CrewRecord, CrewTrack } from '../api/types.ts'
import { caseLine, crewGlance, crewOptionText, jobLine, recordLines } from './crewRecord.ts'

const track = (more: Partial<CrewTrack> = {}): CrewTrack => ({ jobs: 5, kept: 5, asked: 0, reworks: 0, defects: 0, failedRechecks: 0, lastMemo: '', lastMemoCase: '', ...more })
const job = (more: Partial<CrewJobRecord> = {}): CrewJobRecord => ({ id: 1, trade: '水電', startsOn: '2026-12-01', endsOn: '2026-12-04', reported: true, dates: 'kept', rework: false, agreedPay: null, dayRate: null, workerDays: 0, memo: '', ...more })
const done = (more: Partial<CrewCaseRecord> = {}): CrewCaseRecord => ({ caseId: 1, caseName: '王宅', jobs: [job()], defects: 0, failedRechecks: 0, defectsShared: false, ...more })
const record = (more: Partial<CrewTrack>, cases: CrewCaseRecord[]): CrewRecord => ({ ...track(more), cases })

describe('crew record', () => {
  it('writes the totals as sentences and says what the system cannot tell', () => {
    expect(recordLines(record({ jobs: 4, kept: 2, asked: 1, reworks: 1, defects: 3, failedRechecks: 1 }, [done(), done({ defectsShared: true })]))).toEqual([
      '合作 2 案，做過 4 次。',
      '2 次照排定日期做完，1 次請求改期，1 次看不出有沒有照日期。',
      '缺失 3 項，1 項複驗沒過，補做 1 次。',
      '有 1 案同工種不只一位師傅，缺失分不出是誰的，沒算進來。',
    ])
    expect(recordLines(record({}, [done()]))[2]).toBe('沒有缺失，也沒有補做。')
    expect(recordLines(record({}, [done({ defectsShared: true })]))[2]).toBe('沒有補做。')
  })

  it('describes each job and the agreed pay of the case', () => {
    expect(jobLine(job(), '2026-12-25')).toBe('水電・12/1（二）～12/4（五）・照日期做完')
    expect(jobLine(job({ dates: '', reported: false, endsOn: '2026-12-01' }), '2026-12-25')).toBe('水電・12/1（二）・沒回報完工')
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
    const ming = { name: '阿明', trades: ['水電'], phone: '0912' } as unknown as CrewContact
    expect(crewOptionText(ming)).toBe('阿明・水電・0912')
    expect(crewOptionText({ ...ming, track: track({ lastMemo: '會準時' }) })).toBe('阿明・水電・會準時')
  })
})
