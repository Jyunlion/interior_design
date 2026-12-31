import { describe, expect, it } from 'vitest'
import type { Case, CaseClientTodo } from '../api/types.ts'
import { caseCardPath, caseStage, caseStageText, clientTodosWaiting, landingTab, matchesQuery, sentTodos } from './attention.ts'

const base: Case = {
  id: 1,
  name: '王先生 信義區住宅',
  clientName: '王大明',
  clientPhone: '0912345678',
  address: '台北市信義區松仁路',
  areaPing: 30,
  needsPermit: false,
  permitStage: '',
  warrantyStart: '',
  warrantyMonths: 12,
  startOn: '',
  finishOn: '',
  siteRules: '',
  offWeekdays: [0],
  workOnHolidays: false,
  extraOffDates: [],
  workHours: '',
  warranty: null,
  notes: '',
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-01T00:00:00Z',
  archivedAt: null,
  acceptedAt: null,
  acceptedBy: '',
  acceptanceSigned: false,
  summary: {
    confirmedQuoteTotal: 0,
    approvedChangeTotal: 0,
    pendingChangeTotal: 0,
    contractTotal: 0,
    changeOrderPercent: 0,
    changeOrderWarning: false,
    paidTotal: 0,
    overduePaymentsCount: 0,
    signedDocumentsCount: 0,
    openPunchItems: 0,
    pendingSelections: 0,
    quoteWaitingDays: null,
  },
}

describe('caseCardPath', () => {
  const card = (summary: Partial<Case['summary']>) => caseCardPath({ ...base, summary: { ...base.summary, ...summary } })

  it('opens the design work while quoting and the agreements afterwards when no flag has its own destination', () => {
    expect(caseCardPath(base)).toBe('/cases/1?tab=design')
    expect(card({ clientTodos: 2, overdueClientTodos: 1 })).toBe('/cases/1?tab=design')
    expect(card({ overdueTodos: 2 })).toBe('/cases/1?tab=design')
    expect(card({ quoteWaitingDays: 5 })).toBe('/cases/1?tab=design')
    expect(card({ confirmedQuoteTotal: 500000 })).toBe('/cases/1?tab=quotes')
    expect(caseCardPath({ ...base, acceptedAt: '2026-12-01T00:00:00Z' })).toBe('/cases/1?tab=quotes')
  })

  it.each([
    ['an overdue payment', { overduePaymentsCount: 1, paymentOverdueDays: 13, paymentOverdueCount: 1 }, 'payments'],
    ['a change order past its reply deadline', { changeReplyOverdue: 1, pendingChangeTotal: 5000 }, 'changes'],
    ['a pending transfer report', { pendingTransferReports: 1 }, 'payments'],
    ['a transfer reported on an overdue payment', { overduePaymentsCount: 1, overdueTransferReported: 1 }, 'payments'],
    ['an appointment reschedule request', { appointmentRequests: 1 }, 'visits'],
    ['a crew waiting on a site issue, ahead of an overdue payment', { openCrewIssues: 1, waitingCrewIssues: 1, paymentOverdueDays: 13 }, 'schedule'],
    ['a change-order draft a crew stopped for', { crewChangeDrafts: [21] }, 'schedule'],
    ['a client decision the crew has not heard', { crewResultsToTell: [21] }, 'schedule'],
    ['options the client disliked', { selectionsToRedo: 1 }, 'selections'],
    ['a price difference without a change order', { selectionsToPrice: 1 }, 'selections'],
    ['a draft made from a request', { changeDrafts: [21] }, 'changes'],
    ['an open site issue', { openCrewIssues: 1 }, 'schedule'],
    ['an open client request', { openClientRequests: 1 }, 'changes'],
    ['an unanswered question about a quote', { openClientRequests: 1, openQuoteQuestions: 1 }, 'quotes'],
    ['an unanswered question about a design agreement', { openClientRequests: 1, openAgreementQuestions: 1 }, 'design-agreement'],
    ['an unanswered question about a drawing', { openClientRequests: 1, openDrawingQuestions: 1 }, 'documents'],
    ['an unanswered question about the settlement', { openClientRequests: 1, openSettlementQuestions: 1 }, 'payments'],
    ['an unanswered question about a meeting note', { openClientRequests: 1, openMeetingQuestions: 1 }, 'meetings'],
    ['needs the client added', { needsToReview: 1 }, 'design'],
    ['a proposal the client asked to change', { proposalsAsked: [6] }, 'proposals'],
    ['a list the client asked to change', { listsAsked: ['outlets'] }, 'design'],
    ['an open repair', { openRepairs: 1 }, 'punch'],
    ['a spot the client circled', { openDefectReports: 1 }, 'punch'],
    ['an overdue deposit', { overdueDeposits: 1 }, 'deposits'],
    ['a deposit without a refund date', { depositsMissingRefundDate: 1 }, 'deposits'],
    ['retention ready to bill', { retentionDue: 1 }, 'payments'],
    ['a milestone ready to bill', { billingReady: 1 }, 'payments'],
    ['a change order awaiting signature', { pendingChangeTotal: 12000 }, 'changes'],
    ['change orders past 20%', { changeOrderWarning: true }, 'changes'],
    ['open punch items', { openPunchItems: 3 }, 'punch'],
    ['pending selections', { pendingSelections: 2 }, 'selections'],
    ['an overdue material order', { materialOrdersOverdue: 1 }, 'selections'],
    ['a material order arriving after the crew', { materialOrdersLate: 1 }, 'selections'],
  ] as [string, Partial<Case['summary']>, string][])('opens the matching tab for %s', (_, summary, tab) => {
    expect(card(summary)).toBe(`/cases/1?tab=${tab}`)
  })

  it('opens the top of the case, where the short list is, instead of jumping into a long list', () => {
    expect(card({ clientRemindsDue: 2 })).toBe('/cases/1?tab=design')
    expect(card({ openCrewRequests: 2 })).toBe('/cases/1?tab=design')
    expect(card({ pendingCrewClaims: 2 })).toBe('/cases/1?tab=design')
  })

  it('follows the precedence list when several flags show at once', () => {
    const everything: Partial<Case['summary']> = {
      clientTodos: 2,
      overdueClientTodos: 1,
      overduePaymentsCount: 1,
      paymentOverdueDays: 13,
      changeReplyOverdue: 1,
      pendingTransferReports: 1,
      appointmentRequests: 1,
      openCrewRequests: 1,
      openClientRequests: 1,
      openRepairs: 1,
      overdueDeposits: 1,
      retentionDue: 1,
      pendingChangeTotal: 3000,
      openPunchItems: 1,
      pendingSelections: 1,
      overdueTodos: 1,
      overdueCrewReports: 1,
    }
    const order: [keyof Case['summary'], string][] = [
      ['paymentOverdueDays', 'payments'],
      ['changeReplyOverdue', 'changes'],
      ['pendingTransferReports', 'payments'],
      ['appointmentRequests', 'visits'],
      ['openCrewRequests', ''],
      ['openClientRequests', 'changes'],
      ['openRepairs', 'punch'],
      ['overdueDeposits', 'deposits'],
      ['retentionDue', 'payments'],
      ['pendingChangeTotal', 'changes'],
      ['openPunchItems', 'punch'],
      ['pendingSelections', 'selections'],
      ['overdueCrewReports', 'schedule'],
    ]
    let remaining = { ...everything }
    for (const [flag, tab] of order) {
      expect(card(remaining)).toBe(`/cases/1?tab=${tab || 'design'}`)
      remaining = { ...remaining, [flag]: flag === 'paymentOverdueDays' ? undefined : 0 }
    }
    expect(card(remaining)).toBe('/cases/1?tab=design')
  })
})

describe('how many things wait on the client', () => {
  it('leaves out a quote the designer has to update first and links not sent yet', () => {
    expect(clientTodosWaiting({ ...base.summary, clientTodos: 3, outdatedCreditQuotes: [6] })).toBe(2)
    expect(clientTodosWaiting(base.summary)).toBe(0)
    const todos = [{ kind: 'quote', unsent: true }, { kind: 'payment' }, { kind: 'change_order', unsent: false }] as CaseClientTodo[]
    expect(sentTodos(todos).map(({ kind }) => kind)).toEqual(['payment', 'change_order'])
  })
})

describe('matchesQuery', () => {
  it('matches name, client, address and phone', () => {
    expect(matchesQuery(base, '信義')).toBe(true)
    expect(matchesQuery(base, '王大明')).toBe(true)
    expect(matchesQuery(base, '0912')).toBe(true)
    expect(matchesQuery(base, '板橋')).toBe(false)
    expect(matchesQuery(base, '  ')).toBe(true)
  })

  it('calls a case without a quote on its way 設計中, but opens it on the design work either way', () => {
    const designing: Case = { ...base, summary: { ...base.summary, stillDesigning: true } }
    expect([caseStage(designing), caseStageText(designing), caseStageText(base)]).toEqual(['designing', '設計中', '報價中'])
    expect([landingTab(designing), landingTab(base)]).toEqual(['design', 'design'])
  })

  it('places a case in the quoting, building or done stage', () => {
    expect(caseStage(base)).toBe('quoting')
    const building: Case = { ...base, summary: { ...base.summary, confirmedQuoteTotal: 100000 } }
    expect(caseStage(building)).toBe('building')
    expect(caseStage({ ...building, acceptedAt: '2026-12-01T00:00:00Z' })).toBe('done')
  })

  it('calls a signed case 待開工 until somebody works there', () => {
    const signed: Case = { ...base, summary: { ...base.summary, confirmedQuoteTotal: 100000 } }
    const working = { phase: 'working', current: [], next: [] } as unknown as NonNullable<Case['stage']>
    expect(caseStageText(signed)).toBe('待開工')
    expect(caseStageText({ ...signed, stage: { ...working, phase: 'not_started' } })).toBe('待開工')
    expect(caseStageText({ ...signed, stage: working })).toBe('施工中')
    expect(caseStageText({ ...signed, crewCame: true })).toBe('施工中')
    expect(caseStageText({ ...signed, constructionFinishedAt: '2026-12-01T00:00:00Z' })).toBe('施工中')
    expect(caseStageText({ ...signed, acceptedAt: '2026-12-01T00:00:00Z' })).toBe('已完工')
  })
})

describe('design steps due', () => {
  const due = [{ name: '平面配置', dueOn: '2026-12-21' }, { name: '提案', dueOn: '2026-12-23' }]
  const withSteps = { ...base, summary: { ...base.summary, designStepsDue: due } }

  it('opens the design schedule', () => {
    expect(caseCardPath(withSteps)).toBe('/cases/1?tab=design-steps')
  })

  it('lets a waiting client go first', () => {
    expect(caseCardPath({ ...withSteps, summary: { ...withSteps.summary, openQuoteQuestions: 1 } })).toBe('/cases/1?tab=quotes')
  })
})
