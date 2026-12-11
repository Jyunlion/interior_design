import { describe, expect, it } from 'vitest'
import type { CrewAssignment, SiteLog } from '../api/types.ts'
import { comingUp, logsThisWeek, weeklyReport } from './weeklyReport.ts'

const today = '2026-12-10'

function log(id: number, logDate: string, summary: string, concealedWork = false): SiteLog {
  return { id, caseId: 1, logDate, summary, concealedWork, photoIds: [], createdAt: '' }
}

function assignment(id: number, trade: string, startsOn: string, endsOn: string): CrewAssignment {
  return { id, caseId: 1, caseName: '王宅', caseAddress: '', siteRules: '', trade, crewName: '', crewPhone: '', startsOn, endsOn, note: '', confirmedAt: null, confirmedBy: '', doneAt: null, doneBy: '', doneNote: '', photoIds: [], reschedule: null }
}

describe('logsThisWeek', () => {
  it('keeps the last seven days in date order', () => {
    const logs = [log(3, '2026-12-10', 'c'), log(1, '2026-12-03', 'old'), log(2, '2026-12-04', 'a')]
    expect(logsThisWeek(logs, today).map((l) => l.id)).toEqual([2, 3])
  })
})

describe('comingUp', () => {
  it('keeps work that continues after today and starts within a week', () => {
    const list = [
      assignment(1, '拆除', '2026-12-01', '2026-12-10'),
      assignment(2, '水電', '2026-12-08', '2026-12-12'),
      assignment(3, '木作', '2026-12-17', '2026-12-24'),
      assignment(4, '油漆', '2026-12-18', '2026-12-20'),
    ]
    expect(comingUp(list, today).map((a) => a.id)).toEqual([2, 3])
  })
})

describe('weeklyReport', () => {
  it('writes the week of logs and the coming work', () => {
    const logs = [log(1, '2026-12-08', '拆除完成\n 清運 2 車 '), log(2, '2026-12-09', '水電配管', true)]
    const list = [assignment(1, '水電', '2026-12-08', '2026-12-12'), assignment(2, '木作', '2026-12-14', '2026-12-20')]
    expect(weeklyReport({ name: '王宅', clientName: '王先生' }, logs, list, today)).toBe(
      [
        '王先生您好，「王宅」本週（12/4（五）～12/10（四））施工進度：',
        '・12/8（二） 拆除完成；清運 2 車',
        '・12/9（三） 水電配管（隱蔽工程已拍照留存）',
        '',
        '接下來一週預定：',
        '・12/11（五）～12/12（六） 水電',
        '・12/14（一）～12/20（日） 木作',
        '',
        '有問題隨時跟我說，謝謝！',
      ].join('\n'),
    )
  })

  it('says when nothing happened this week', () => {
    expect(weeklyReport({ name: '王宅', clientName: '' }, [], [], today)).toBe(
      ['您好，「王宅」本週（12/4（五）～12/10（四））施工進度：', '・本週沒有施工', '', '有問題隨時跟我說，謝謝！'].join('\n'),
    )
  })

  it('mentions the planned finish date until it passes or the client accepts', () => {
    const report = (c: { finishOn: string; acceptedAt?: string | null }) => weeklyReport({ name: '王宅', clientName: '', ...c }, [], [], today)
    expect(report({ finishOn: '2027-02-28' })).toContain('\n\n預計 2027/2/28 完工。\n\n有問題隨時跟我說')
    expect(report({ finishOn: '2026-12-01' })).not.toContain('完工')
    expect(report({ finishOn: '2027-02-28', acceptedAt: '2026-12-09T02:00:00Z' })).not.toContain('完工')
  })
})
