import { describe, expect, it } from 'vitest'
import type { Activity, ActivityKind, CaseSummary, TaskSnoozeClearInput } from '../api/types.ts'
import { freshReplies } from './freshReplies.ts'
import { splitListed } from './recentActivity.ts'
import type { HomeTask } from './homeTasks.ts'
import type { TaskGroup } from './taskOrder.ts'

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

  it('puts the newest first, whatever it is', () => {
    const day = [reply('client_request', '提問', '2026-12-20T01:00:00Z'), reply('crew_claim', '請款', '2026-12-20T03:00:00Z'), reply('quote_confirmed', '報價', '2026-12-20T02:00:00Z'), reply('change_order_rejected', '不同意', '2026-12-20T04:00:00Z')]
    expect(fresh(day)).toEqual(['不同意', '請款', '報價', '提問'])
  })

  it('says a client declined or a crew wants another day even when the first rows hold that case', () => {
    expect(fresh([reply('change_order_rejected', '#2 陽台')], { atTop: [topRow('crewResults', 3)] })).toEqual(['#2 陽台'])
    expect(fresh([reply('selections_rejected', '客廳 地磚')], { atTop: [topRow('selectionsToRedo', 3)] })).toEqual(['客廳 地磚'])
    expect(fresh([reply('crew_reschedule', '泥作改到 12/28')], { atTop: [topRow('crewReschedules', 3)] })).toEqual(['泥作改到 12/28'])
  })

  it('never leads with an older reply because the first rows already say the newest', () => {
    const day = [reply('client_request', '剛問的', '2026-12-20T03:00:00Z'), reply('client_request', '早上問的', '2026-12-20T02:00:00Z'), reply('crew_claim', '請款', '2026-12-20T01:00:00Z')]
    expect(fresh(day, { atTop: [topRow('clientReplies', 3)] })).toEqual(['剛問的', '請款'])
  })

  it('leads with the newest signature, acceptance and handover included', () => {
    const day = [reply('quote_confirmed', '第 1 版報價', '2026-12-20T04:20:00Z'), reply('handover_signed', '點交', '2026-12-20T07:00:00Z'), reply('settlement_signed', '結算單 第 1 版', '2026-12-20T08:00:00Z'), reply('case_accepted', '驗收', '2026-12-20T06:00:00Z')]
    const cases = [{ id: 3, summary: {} as CaseSummary }]
    const { waiting } = splitListed({ activities: day, since }, cases, [])
    expect(freshReplies({ waiting, since, cases, atTop: [], snoozed: [] }).map(({ title }) => title)).toEqual(['結算單 第 1 版', '點交', '驗收', '第 1 版報價'])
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
