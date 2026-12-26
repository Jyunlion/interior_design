import { describe, expect, it } from 'vitest'
import type { Activity, ActivityKind, CaseSummary, TaskSnoozeClearInput } from '../api/types.ts'
import { freshReplies } from './freshReplies.ts'
import type { HomeTask } from './homeTasks.ts'
import type { TaskGroup } from './todayTasks.ts'

const since = '2026-12-19T04:00:00.000Z'

function reply(kind: ActivityKind, title: string, at = '2026-12-20T01:00:00Z', caseId = 3): Activity {
  return { kind, caseId, caseName: '王宅', title, by: '王太太', at, detail: '', nextTrade: null }
}

function topRow(group: TaskGroup, caseId: number, waitingDays?: number): HomeTask {
  return { group, items: [{ key: `${group}-${caseId}`, caseId, waitingDays }] } as unknown as HomeTask
}

type Around = { summary?: Partial<CaseSummary>; atTop?: HomeTask[]; snoozed?: TaskSnoozeClearInput[] }

function fresh(waiting: Activity[], { summary = {}, atTop = [], snoozed = [] }: Around = {}): string[] {
  return freshReplies({ waiting, since, cases: [{ id: 3, summary: summary as CaseSummary }], atTop, snoozed }).map(({ title }) => title)
}

describe('replies that just came in', () => {
  it('keeps the last 24 hours only', () => {
    expect(fresh([reply('client_request', '今天問的'), reply('client_request', '前天問的', '2026-12-18T01:00:00Z')])).toEqual(['今天問的'])
  })

  it('leaves out what the first rows already say, unless that row leads with an older wait', () => {
    const asked = [reply('client_request', '今天問的')]
    expect(fresh(asked, { atTop: [topRow('clientReplies', 3)] })).toEqual([])
    expect(fresh(asked, { atTop: [topRow('clientReplies', 3, 46)] })).toEqual(['今天問的'])
    expect(fresh(asked, { atTop: [topRow('clientReplies', 4)] })).toEqual(['今天問的'])
  })

  it('puts a question before a newer claim or report', () => {
    expect(fresh([reply('crew_claim', '請款'), reply('client_request', '今天問的', '2026-12-19T20:00:00Z')])).toEqual(['今天問的', '請款'])
  })

  it('leaves out what was put off for that case or for the whole row', () => {
    const asked = [reply('client_request', '今天問的')]
    expect(fresh(asked, { snoozed: [{ taskKey: 'clientReplies', fingerprint: 'clientReplies-3|王宅|等 天' }] })).toEqual([])
    expect(fresh(asked, { snoozed: [{ taskKey: 'clientReplies', fingerprint: '業主在等回覆 2 案|王宅、林宅' }] })).toEqual([])
    expect(fresh(asked, { snoozed: [{ taskKey: 'clientReplies', fingerprint: 'clientReplies-31|林宅|等 天' }] })).toEqual(['今天問的'])
  })

  it('does not call a handled one new while an older one of its kind still waits', () => {
    const reports = [reply('transfer_reported', '第二筆'), reply('transfer_reported', '第一筆', '2026-12-19T09:00:00Z')]
    expect(fresh(reports)).toEqual(['第二筆', '第一筆'])
    expect(fresh(reports, { summary: { waitingSince: { transferReports: '2026-12-10' } } })).toEqual(['第二筆'])
    expect(fresh(reports, { summary: { waitingSince: { transferReports: '2026-12-19' } } })).toEqual(['第二筆', '第一筆'])
  })
})
