import { describe, expect, it } from 'vitest'
import type { Activity, ActivityKind, CaseSummary } from '../api/types.ts'
import { recentReplies, splitListed } from './recentActivity.ts'

function reply(kind: ActivityKind, title: string, hour: number, extra: Partial<Activity> = {}): Activity {
  return { kind, caseId: 3, caseName: '王宅', title, by: '某人', at: `2026-12-10T${String(hour).padStart(2, '0')}:00:00Z`, detail: '', nextTrade: null, ...extra }
}

function caseWaiting(summary: Partial<CaseSummary>) {
  return [{ id: 3, summary: summary as CaseSummary }]
}

const since = '2026-12-10T04:00:00Z'

const titles = (activities: Activity[], summary: Partial<CaseSummary>, intakes: number[] = []) => splitListed({ activities, since }, caseWaiting(summary), intakes).others.map(({ title }) => title)

describe('replies still listed above', () => {
  const claims = [reply('crew_claim', '已付清', 1), reply('crew_claim', '新的請款', 9), reply('crew_claim', '中間那筆', 5)]

  it('leaves out as many of the newest as still wait, and keeps the ones already handled', () => {
    expect(titles(claims, { pendingCrewClaims: 2 })).toEqual(['已付清'])
    expect(titles(claims, { pendingCrewClaims: 0 })).toEqual(['新的請款', '中間那筆', '已付清'])
  })

  it.each([
    ['crew_request', { openCrewRequests: 1 }],
    ['crew_issue', { openCrewIssues: 1 }],
    ['crew_reschedule', { crewReschedules: [{ assignmentId: 1 } as never] }],
    ['crew_done', { crewDoneToConfirm: 1 }],
    ['client_request', { openClientRequests: 1 }],
    ['appointment_reschedule', { appointmentRequests: 1 }],
    ['transfer_reported', { pendingTransferReports: 1 }],
    ['repair_reported', { openRepairs: 1 }],
    ['defect_reported', { openDefectReports: 1 }],
    ['selections_rejected', { selectionsToRedo: 1 }],
    ['proposal_change_asked', { proposalsAsked: [4] }],
  ] as [ActivityKind, Partial<CaseSummary>][])('hides %s only while the home row is there', (kind, summary) => {
    expect(titles([reply(kind, '這件', 3)], summary)).toEqual([])
    expect(titles([reply(kind, '這件', 3)], {})).toEqual(['這件'])
  })

  it('keeps a question that was answered even while an older one waits', () => {
    const asked = [reply('client_request', '剛回完的', 9, { handled: true }), reply('client_request', '還在等的', 2)]
    expect(titles(asked, { openClientRequests: 1 })).toEqual(['剛回完的'])
  })

  it('counts each case on its own and never hides what home does not list', () => {
    const others = [reply('crew_claim', '別案', 8, { caseId: 4 }), reply('meeting_confirmed', '第 1 次會議', 7), reply('crew_claim', '這案', 6)]
    expect(titles(others, { pendingCrewClaims: 5 })).toEqual(['別案', '第 1 次會議'])
  })

  it('lists what the client chose among the fresh replies for a day, then among the recent ones', () => {
    const answers = [reply('selections_confirmed', '選材 3 項', 9), reply('selections_kept', '客廳 地磚', 5), reply('selections_confirmed', '昨天的', 3)]
    const { waiting, others } = splitListed({ activities: answers, since }, caseWaiting({}), [])
    expect(waiting.map(({ title }) => title)).toEqual(['選材 3 項', '客廳 地磚'])
    expect(others.map(({ title }) => title)).toEqual(['昨天的'])
  })

  it('puts what a client answered in an archived case among the fresh replies, except what home lists as a task', () => {
    const archived = { caseId: 8, archived: true }
    const answers = [reply('settlement_signed', '結算單 第 1 版', 9, archived), reply('change_order_approved', '#1 追加', 8, archived), reply('change_order_approved', '昨天的', 2, archived), reply('transfer_reported', '尾款', 9, archived), reply('repair_reported', '報修', 9, archived)]
    const { waiting, others } = splitListed({ activities: answers, since }, [], [])
    expect(waiting.map(({ title }) => title)).toEqual(['結算單 第 1 版', '#1 追加'])
    expect(others.map(({ title }) => title)).toEqual(['尾款', '報修', '昨天的'])
  })

  it.each(['change_order_rejected', 'change_order_approved', 'selection_taken_back'] as ActivityKind[])('keeps %s among the fresh replies for a day even when nobody else needs telling', (kind) => {
    const answers = [reply(kind, '今天的', 9), reply(kind, '昨天的', 3)]
    const { waiting, others } = splitListed({ activities: answers, since }, caseWaiting({ crewResultsToTell: [5] }), [])
    expect([waiting, others].map((list) => list.map(({ title }) => title))).toEqual([['今天的'], ['昨天的']])
  })

  it('puts a signature among the fresh replies for a day', () => {
    const signed = [reply('quote_confirmed', '第 2 版報價', 9), reply('design_agreement_signed', '設計委託', 3)]
    const { waiting, others } = splitListed({ activities: signed, since }, caseWaiting({}), [])
    expect([waiting, others].map((list) => list.map(({ title }) => title))).toEqual([['第 2 版報價'], ['設計委託']])
  })

  it('still waits for new options that a crew entering soon needs, which home lists with that crew', () => {
    const crewReadiness = [{ assignmentId: 3, trade: '泥作', startsOn: '2026-12-13', gaps: [{ kind: 'selection_options', names: ['客廳 地磚'] }] }] as CaseSummary['crewReadiness']
    expect(titles([reply('selections_rejected', '客廳 地磚', 3)], { crewReadiness })).toEqual([])
  })

  it('leaves out a new enquiry while its notice still waits', () => {
    const intake = [reply('intake_submitted', '填好需求調查', 3, { caseId: 0, intakeId: 7 })]
    expect(titles(intake, {}, [7])).toEqual([])
    expect(titles(intake, {}, [8])).toEqual(['填好需求調查'])
  })

  it('starts the recent ones with the newest reply, even one home already lists', () => {
    const claim = reply('crew_claim', '剛剛的請款', 9)
    const meeting = reply('meeting_confirmed', '第 1 次會議', 7)
    const older = reply('crew_claim', '更早的請款', 5)
    const names = (replies: Activity[]) => recentReplies(splitListed({ activities: replies, since }, caseWaiting({ pendingCrewClaims: 2 }), [])).map(({ title }) => title)
    expect(names([meeting, claim, older])).toEqual(['剛剛的請款', '第 1 次會議'])
    expect(names([meeting, older])).toEqual(['第 1 次會議'])
    expect(names([claim, older])).toEqual([])
  })
})
