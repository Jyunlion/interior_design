import { describe, expect, it } from 'vitest'
import type { Case } from '../api/types.ts'
import { cardFlags, caseCardPath, caseFlags, caseStage, matchesQuery, needsAttention, type CaseFlag } from './attention.ts'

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
    changeWaitingDays: null,
  },
}

const tagsOf = (flags: CaseFlag[]) => flags.map(({ label, tone }) => ({ label, tone }))

describe('caseCardPath', () => {
  const card = (summary: Partial<Case['summary']>) => caseCardPath({ ...base, summary: { ...base.summary, ...summary } })

  it('opens the case without a tab when no flag has its own destination', () => {
    expect(caseCardPath(base)).toBe('/cases/1')
    expect(card({ clientTodos: 2, overdueClientTodos: 1 })).toBe('/cases/1')
    expect(card({ overdueTodos: 2 })).toBe('/cases/1')
    expect(card({ quoteWaitingDays: 5, quoteOpened: true })).toBe('/cases/1')
  })

  it.each([
    ['an overdue payment', { overduePaymentsCount: 1, paymentOverdueDays: 13, paymentOverdueCount: 1 }, 'payments'],
    ['a change order past its reply deadline', { changeReplyOverdue: 1, pendingChangeTotal: 5000 }, 'changes'],
    ['a pending transfer report', { pendingTransferReports: 1 }, 'payments'],
    ['a transfer reported on an overdue payment', { overduePaymentsCount: 1, overdueTransferReported: 1 }, 'payments'],
    ['an appointment reschedule request', { appointmentRequests: 1 }, 'schedule'],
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
    ['needs the client added', { needsToReview: 1 }, 'proposals'],
    ['an open repair', { openRepairs: 1 }, 'punch'],
    ['an overdue deposit', { overdueDeposits: 1 }, 'deposits'],
    ['a deposit without a refund date', { depositsMissingRefundDate: 1 }, 'deposits'],
    ['retention ready to bill', { retentionDue: 1 }, 'payments'],
    ['a milestone ready to bill', { billingReady: 1 }, 'payments'],
    ['a change order awaiting signature', { pendingChangeTotal: 12000, changeWaitingDays: 1 }, 'changes'],
    ['change orders past 20%', { changeOrderWarning: true }, 'changes'],
    ['open punch items', { openPunchItems: 3 }, 'punch'],
    ['pending selections', { pendingSelections: 2 }, 'selections'],
    ['an overdue material order', { materialOrdersOverdue: 1 }, 'selections'],
    ['a material order arriving after the crew', { materialOrdersLate: 1 }, 'selections'],
  ] as [string, Partial<Case['summary']>, string][])('opens the matching tab for %s', (_, summary, tab) => {
    expect(card(summary)).toBe(`/cases/1?tab=${tab}`)
  })

  it('opens the folded part of the case page for what the crew asked for or billed', () => {
    expect(card({ openCrewRequests: 2 })).toBe('/cases/1#crew-requests')
    expect(card({ pendingCrewClaims: 2 })).toBe('/cases/1#crew-claims')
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
      ['appointmentRequests', 'schedule'],
      ['openCrewRequests', '#crew-requests'],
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
      expect(card(remaining)).toBe(tab.startsWith('#') ? `/cases/1${tab}` : `/cases/1?tab=${tab}`)
      remaining = { ...remaining, [flag]: flag === 'paymentOverdueDays' ? undefined : 0 }
    }
    expect(card(remaining)).toBe('/cases/1')
  })
})

describe('caseFlags', () => {
  it('leads with how many items wait on the client, red only when some are overdue', () => {
    const waiting: Case = { ...base, summary: { ...base.summary, clientTodos: 3, overduePaymentsCount: 1 } }
    expect(caseFlags(waiting)[0]).toEqual({ label: '等業主 3 項', tone: 'info' })
    const late: Case = { ...base, summary: { ...base.summary, clientTodos: 3, overdueClientTodos: 2 } }
    expect(tagsOf(caseFlags(late))).toEqual([{ label: '等業主 3 項，2 項逾期', tone: 'danger' }])
    expect(needsAttention(late)).toBe(true)
    expect(needsAttention({ ...base, summary: { ...base.summary, clientTodos: 1 } })).toBe(false)
    expect(caseFlags(base)).toEqual([])
  })

  it('flags an overpayment still owed to the client as needing attention', () => {
    const owed: Case = { ...base, archivedAt: '2026-12-10T00:00:00Z', summary: { ...base.summary, paidTotal: 110000, refundedTotal: 6000, overpaymentDue: 4000 } }
    expect(tagsOf(caseFlags(owed))).toEqual([{ label: '溢收 NT$ 4,000 待退', tone: 'attention' }])
    expect(needsAttention(owed)).toBe(true)
    expect(caseFlags({ ...base, summary: { ...base.summary, refundedTotal: 10000, overpaymentDue: 0 } })).toEqual([])
  })

  it('flags overdue and late material orders separately', () => {
    const c: Case = { ...base, summary: { ...base.summary, materialOrdersOverdue: 2, materialOrdersLate: 1 } }
    expect(tagsOf(caseFlags(c))).toEqual([
      { label: '材料逾期未到 2 項', tone: 'attention' },
      { label: '材料到貨晚於進場 1 項', tone: 'attention' },
    ])
  })

  it('lists overdue payments and pending change orders before informational flags', () => {
    const c: Case = {
      ...base,
      needsPermit: true,
      summary: { ...base.summary, overduePaymentsCount: 2, paymentOverdueDays: 12, paymentOverdueCount: 2, pendingChangeTotal: 7200 },
    }
    expect(caseFlags(c).map((flag) => flag.label)).toEqual(['請款逾期 12 天（2 筆）', '變更單待簽 NT$ 7,200', '需室內裝修許可'])
    expect(needsAttention(c)).toBe(true)
  })

  it('shows days overdue for a single late payment and does not nag when the client reported a transfer', () => {
    const one: Case = { ...base, summary: { ...base.summary, overduePaymentsCount: 1, paymentOverdueDays: 3, paymentOverdueCount: 1 } }
    expect(tagsOf(caseFlags(one))).toEqual([{ label: '請款逾期 3 天', tone: 'danger' }])
    const reported: Case = { ...base, summary: { ...base.summary, overduePaymentsCount: 1, overdueTransferReported: 1 } }
    expect(tagsOf(caseFlags(reported))).toEqual([{ label: '業主已回報匯款，待確認', tone: 'attention' }])
    expect(needsAttention(reported)).toBe(true)
  })

  it('flags a pending transfer report even before the payment is overdue', () => {
    const reported: Case = { ...base, summary: { ...base.summary, pendingTransferReports: 1 } }
    expect(tagsOf(caseFlags(reported))).toEqual([{ label: '業主已回報匯款，待確認', tone: 'attention' }])
  })

  it('flags retention that can be requested on an accepted case', () => {
    const one: Case = { ...base, acceptedAt: '2025-12-01T02:00:00Z', summary: { ...base.summary, retentionDue: 1 } }
    expect(caseFlags(one).map((flag) => flag.label)).toEqual(['保留款可以請款了'])
    expect(needsAttention(one)).toBe(true)
    const two: Case = { ...one, summary: { ...one.summary, retentionDue: 2 } }
    expect(caseFlags(two).map((flag) => flag.label)).toEqual(['保留款可以請款了（2 筆）'])
  })

  it('flags milestones whose billing trigger is met', () => {
    const one: Case = { ...base, summary: { ...base.summary, billingReady: 1 } }
    expect(caseFlags(one).map((flag) => flag.label)).toEqual(['可以請款'])
    expect(needsAttention(one)).toBe(true)
    const two: Case = { ...one, summary: { ...one.summary, billingReady: 2 } }
    expect(caseFlags(two).map((flag) => flag.label)).toEqual(['可以請款（2 期）'])
  })

  it('flags open punch items as needing attention', () => {
    const c: Case = { ...base, summary: { ...base.summary, openPunchItems: 3 } }
    expect(caseFlags(c).map((flag) => flag.label)).toEqual(['驗收缺失 3 項'])
    expect(needsAttention(c)).toBe(true)
  })

  it('flags a passed planned finish date until the client accepts', () => {
    const late: Case = { ...base, finishOn: '2026-12-01' }
    expect(caseFlags(late, '2026-12-10').map((flag) => flag.label)).toEqual(['超過預計完工 9 天'])
    expect(caseFlags(late, '2026-12-01')).toEqual([])
    expect(caseFlags({ ...late, acceptedAt: '2026-12-05T02:00:00Z' }, '2026-12-10')).toEqual([])
  })

  it('flags overdue case todos as needing attention', () => {
    const c: Case = { ...base, summary: { ...base.summary, overdueTodos: 2 } }
    expect(caseFlags(c).map((flag) => flag.label)).toEqual(['待辦逾期 2 項'])
    expect(needsAttention(c)).toBe(true)
  })

  it('flags deposits past their expected refund date', () => {
    const c: Case = { ...base, summary: { ...base.summary, overdueDeposits: 1, depositsOutstanding: 30000 } }
    expect(caseFlags(c).map((flag) => flag.label)).toEqual(['押金到期未退 1 筆'])
    expect(needsAttention(c)).toBe(true)
    expect(caseFlags({ ...base, summary: { ...base.summary, depositsOutstanding: 30000 } })).toEqual([])
  })

  it('flags accepted cases with deposits missing an expected refund date', () => {
    const c: Case = { ...base, summary: { ...base.summary, depositsMissingRefundDate: 2, depositsOutstanding: 30000 } }
    expect(caseFlags(c).map((flag) => flag.label)).toEqual(['押金未填退還日 2 筆'])
    expect(needsAttention(c)).toBe(true)
  })

  it('flags open client repair reports as needing attention', () => {
    const c: Case = { ...base, summary: { ...base.summary, openRepairs: 1 } }
    expect(caseFlags(c).map((flag) => flag.label)).toEqual(['業主報修 1 項'])
    expect(needsAttention(c)).toBe(true)
  })

  it('flags change requests the client is waiting on', () => {
    const c: Case = { ...base, summary: { ...base.summary, openClientRequests: 2 } }
    expect(caseFlags(c).map((flag) => flag.label)).toEqual(['業主提問或調整 2 項'])
    expect(needsAttention(c)).toBe(true)
  })

  it('flags materials or preparation the crew asked for', () => {
    const c: Case = { ...base, summary: { ...base.summary, openCrewRequests: 3 } }
    expect(caseFlags(c).map((flag) => flag.label)).toEqual(['師傅要的東西 3 項'])
    expect(needsAttention(c)).toBe(true)
  })

  it('notes linked crews who passed their end date without a done report, without making the case urgent', () => {
    const c: Case = { ...base, summary: { ...base.summary, overdueCrewReports: 2 } }
    expect(tagsOf(caseFlags(c))).toEqual([{ label: '師傅沒回報完工 2 組', tone: 'info' }])
    expect(needsAttention(c)).toBe(false)
    expect(caseCardPath(c)).toBe('/cases/1?tab=schedule')
  })

  it('flags clients asking to move an onsite appointment', () => {
    const c: Case = { ...base, summary: { ...base.summary, appointmentRequests: 2 } }
    expect(caseFlags(c).map((flag) => flag.label)).toEqual(['業主想改到場時間 2 個'])
    expect(needsAttention(c)).toBe(true)
  })

  it('asks for a follow-up when a quote waits three days or more', () => {
    const waiting = (days: number): Case => ({ ...base, summary: { ...base.summary, quoteWaitingDays: days } })
    expect(caseFlags(waiting(2))).toEqual([])
    expect(caseFlags(waiting(3)).map((flag) => flag.label)).toEqual(['報價送出 3 天未確認，業主還沒開'])
    expect(needsAttention(waiting(3))).toBe(true)
  })

  it('tells whether the client has read a waiting quote', () => {
    const read = (days: number): Case => ({ ...base, summary: { ...base.summary, quoteWaitingDays: days, quoteOpened: true } })
    expect(tagsOf(caseFlags(read(1)))).toEqual([{ label: '報價已讀未確認', tone: 'info' }])
    expect(caseFlags(read(4)).map((flag) => flag.label)).toEqual(['報價送出 4 天未確認，業主已讀'])
  })

  it('says how long a change order has waited for the client', () => {
    const c: Case = { ...base, summary: { ...base.summary, pendingChangeTotal: 7200, changeWaitingDays: 5 } }
    expect(caseFlags(c).map((flag) => flag.label)).toEqual(['變更單待簽 NT$ 7,200，已 5 天，業主還沒開'])
    const read: Case = { ...c, summary: { ...c.summary, changeWaitingDays: 1, changeOpened: true } }
    expect(caseFlags(read).map((flag) => flag.label)).toEqual(['變更單待簽 NT$ 7,200，業主已讀'])
  })

  it('flags change orders past their reply deadline', () => {
    const c: Case = { ...base, summary: { ...base.summary, changeReplyOverdue: 2 } }
    expect(tagsOf(caseFlags(c))).toEqual([{ label: '變更單超過回覆期限 2 張', tone: 'danger' }])
    expect(needsAttention(c)).toBe(true)
  })

  it('warns that a sent quote is about to expire, after red items and before the rest', () => {
    const soon = (days: number, extra: Partial<Case['summary']> = {}): Case => ({ ...base, summary: { ...base.summary, quoteExpiresInDays: days, ...extra } })
    expect(tagsOf(caseFlags(soon(2)))).toEqual([{ label: '報價 2 天後到期', tone: 'attention' }])
    expect(caseFlags(soon(0)).map((flag) => flag.label)).toEqual(['報價今天到期'])
    expect(needsAttention(soon(3))).toBe(true)
    expect(caseFlags(soon(1, { paymentOverdueDays: 5, changeReplyOverdue: 1, billingReady: 1 })).map((flag) => flag.label)).toEqual([
      '請款逾期 5 天',
      '變更單超過回覆期限 1 張',
      '報價 1 天後到期',
      '可以請款',
    ])
    expect(caseCardPath(soon(1, { billingReady: 1 }))).toBe('/cases/1?tab=quotes')
    expect(caseCardPath(soon(1, { paymentOverdueDays: 5 }))).toBe('/cases/1?tab=payments')
    expect(caseFlags({ ...base, summary: { ...base.summary, quoteExpiresInDays: null } })).toEqual([])
  })

  it('asks the designer to nudge the client after red items and quote expiry, opening the waiting list', () => {
    const due = (count: number, extra: Partial<Case['summary']> = {}): Case => ({ ...base, summary: { ...base.summary, clientRemindsDue: count, ...extra } })
    expect(tagsOf(caseFlags(due(2)))).toEqual([{ label: '該提醒業主（2 份）', tone: 'attention' }])
    expect(needsAttention(due(1))).toBe(true)
    expect(caseFlags(due(0))).toEqual([])
    expect(caseFlags(due(1, { paymentOverdueDays: 5, quoteExpiresInDays: 2, pendingTransferReports: 1 })).map((flag) => flag.label)).toEqual([
      '請款逾期 5 天',
      '報價 2 天後到期',
      '業主已回報匯款，待確認',
    ])
    expect(caseFlags(due(2, { quoteExpiresInDays: 2 })).map((flag) => flag.label)).toEqual(['報價 2 天後到期', '該提醒業主（2 份）'])
    expect(caseCardPath(due(1, { pendingTransferReports: 1, billingReady: 1 }))).toBe('/cases/1#waiting-client')
    expect(caseCardPath(due(1, { quoteExpiresInDays: 2 }))).toBe('/cases/1?tab=quotes')
    expect(caseCardPath(due(1, { changeReplyOverdue: 1 }))).toBe('/cases/1?tab=changes')
  })

  it('reminds the designer when the warranty is about to end', () => {
    const c: Case = { ...base, warranty: { startsOn: '2025-12-20', endsOn: '2026-12-20', daysLeft: 10, status: 'expiring' } }
    expect(caseFlags(c).map((flag) => flag.label)).toEqual(['保固 10 天後到期'])
    expect(needsAttention({ ...base, warranty: { ...c.warranty!, status: 'active', daysLeft: 200 } })).toBe(false)
  })

  it('mentions selections waiting for the client without marking the case urgent', () => {
    const c: Case = { ...base, summary: { ...base.summary, pendingSelections: 2 } }
    expect(caseFlags(c).map((flag) => flag.label)).toEqual(['選材待確認 2 項'])
    expect(needsAttention(c)).toBe(false)
  })

  it('does not treat a permit reminder alone as needing attention', () => {
    expect(needsAttention({ ...base, needsPermit: true })).toBe(false)
  })

  it('follows the permit through building and completion', () => {
    const permit = (permitStage: Case['permitStage'], quoted: boolean, accepted: boolean): string[] =>
      caseFlags({
        ...base,
        needsPermit: true,
        permitStage,
        acceptedAt: accepted ? '2026-12-01T00:00:00Z' : null,
        summary: { ...base.summary, confirmedQuoteTotal: quoted ? 500000 : 0 },
      }).map((flag) => flag.label)
    expect(permit('reviewing', false, false)).toEqual(['裝修許可審查中'])
    expect(permit('', true, false)).toEqual(['尚未取得裝修許可'])
    expect(permit('reviewing', true, false)).toEqual(['尚未取得裝修許可'])
    expect(permit('approved', true, false)).toEqual([])
    expect(permit('approved', true, true)).toEqual(['待申請竣工查驗'])
    expect(permit('certified', true, true)).toEqual([])
    expect(needsAttention({ ...base, needsPermit: true, permitStage: '', summary: { ...base.summary, confirmedQuoteTotal: 1 } })).toBe(true)
  })
})

describe('merged card tags', () => {
  const withSummary = (summary: Partial<Case['summary']>): Case => ({ ...base, summary: { ...base.summary, ...summary } })
  const labels = (summary: Partial<Case['summary']>) => caseFlags(withSummary(summary)).map((flag) => flag.label)

  it('names each waiting document once and keeps the most actionable wording', () => {
    expect(labels({ clientTodos: 6, overdueClientTodos: 1, clientRemindsDue: 4, clientRemindsExpired: 1, pendingChangeTotal: 30000, changeWaitingDays: 0 })).toEqual([
      '該提醒業主（4 份），1 份已過期',
      '變更單待簽 NT$ 30,000',
    ])
    expect(labels({ clientTodos: 1, quoteExpiresInDays: 2, quoteWaitingDays: 28 })).toEqual(['報價 2 天後到期，業主還沒開'])
    expect(labels({ clientTodos: 1, overdueClientTodos: 1, changeReplyOverdue: 1, clientRemindsDue: 1, pendingChangeTotal: 7200, changeWaitingDays: 9 })).toEqual([
      '變更單超過回覆期限 1 張，待簽 NT$ 7,200',
    ])
    expect(labels({ clientTodos: 1, overdueClientTodos: 1, paymentOverdueDays: 5, paymentOverdueCount: 1 })).toEqual(['請款逾期 5 天'])
    expect(labels({ clientTodos: 3, clientRemindsDue: 1, selectionRemindsDue: 1, pendingSelections: 4 })).toEqual(['該提醒業主（1 份）'])
  })

  it('still says something is overdue when no other tag explains it', () => {
    expect(labels({ clientTodos: 3, overdueClientTodos: 2, paymentOverdueDays: 5, paymentOverdueCount: 1 })).toEqual(['請款逾期 5 天', '等業主 3 項，1 項逾期'])
    expect(labels({ clientTodos: 2, overdueClientTodos: 1, clientRemindsDue: 1 })).toEqual(['等業主 2 項，1 項逾期', '該提醒業主（1 份）'])
  })

  it('shows at most a handful of tags but never hides money or a waiting crew, and counts the rest', () => {
    const busy = withSummary({ waitingCrewIssues: 1, pendingTransferReports: 1, billingReady: 1, pendingCrewClaims: 2, overpaymentDue: 500, openClientRequests: 1, openCrewRequests: 1, openPunchItems: 3 })
    const { shown, more } = cardFlags(busy)
    expect(shown.map((flag) => flag.label)).toEqual(['師傅停下來等你回覆 1 件', '業主已回報匯款，待確認', '可以請款', '師傅請款待核對 2 筆', '溢收 NT$ 500 待退'])
    expect(more).toBe(3)
    expect(cardFlags(withSummary({ openClientRequests: 1, openCrewRequests: 1, openPunchItems: 3 })).more).toBe(0)
  })

  it('leaves out the tag that only repeats why the case is listed', () => {
    const c = withSummary({ pendingCrewClaims: 2, openPunchItems: 3 })
    expect(cardFlags(c, 'crewClaims').shown.map((flag) => flag.label)).toEqual(['驗收缺失 3 項'])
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

  it('places a case in the quoting, building or done stage', () => {
    expect(caseStage(base)).toBe('quoting')
    const building: Case = { ...base, summary: { ...base.summary, confirmedQuoteTotal: 100000 } }
    expect(caseStage(building)).toBe('building')
    expect(caseStage({ ...building, acceptedAt: '2026-12-01T00:00:00Z' })).toBe('done')
  })
})

describe('design step flags', () => {
  const due = [{ name: '平面配置', dueOn: '2026-12-21' }, { name: '提案', dueOn: '2026-12-23' }]
  const withSteps = { ...base, summary: { ...base.summary, designStepsDue: due } }

  it('flags the first due step and opens the schedule', () => {
    expect(caseFlags(withSteps, '2026-12-22')).toEqual([{ label: '設計：平面配置 12/21（一），另有 1 步', tone: 'attention', like: 'designSteps' }])
    expect(caseCardPath(withSteps)).toBe('/cases/1?tab=design-steps')
  })

  it('lets a waiting client go first', () => {
    expect(caseCardPath({ ...withSteps, summary: { ...withSteps.summary, openQuoteQuestions: 1 } })).toBe('/cases/1?tab=quotes')
  })
})
