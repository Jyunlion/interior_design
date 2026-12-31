import { cleanup, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Case, CaseSummary, CrewReadiness } from '../api/types.ts'
import { addDays } from '../lib/dateText.ts'
import { todayInTaipei } from '../lib/format.ts'
import { homeTasks } from '../lib/homeTasks.ts'
import type { TaskGroup } from '../lib/taskOrder.ts'
import { itemTarget } from '../lib/taskSnooze.ts'
import { settleEffects } from '../test/settle.ts'
import CaseDetailPage from './CaseDetailPage.tsx'
import CaseListPage from './CaseListPage.tsx'

const today = todayInTaipei()
const inDays = (days: number) => addDays(today, days)

const quiet: CaseSummary = {
  confirmedQuoteTotal: 0, approvedChangeTotal: 0, pendingChangeTotal: 0, contractTotal: 0, changeOrderPercent: 0, changeOrderWarning: false, paidTotal: 0,
  overduePaymentsCount: 0, signedDocumentsCount: 0, openPunchItems: 0, pendingSelections: 0, quoteWaitingDays: null,
}

type Sample = { summary: Partial<CaseSummary>; extra?: Partial<Case>; lists?: Record<string, unknown[]>; urgent: number }

const crew = (startsOn: string, kind: CrewReadiness['gaps'][number]['kind'] = 'selections'): CrewReadiness[] => [{ assignmentId: 3, trade: '泥作', crewName: '阿土', startsOn, gaps: [{ kind, names: ['地磚'], sent: true }] }]
const visit = (startsOn: string) => ({ assignmentId: 9, trade: '水電', crewName: '阿明', startsOn, endsOn: startsOn })
const decision = (by: string) => ({ item: '地磚', location: '客廳', by })
const todo = (id: number, dueOn: string) => ({ id, caseId: 1, caseName: '', title: `事 ${id}`, dueOn, forClient: false, createdAt: '', doneAt: null, clientDoneBy: '', clientReply: '', clientPhotoIds: [], designerAckAt: null, designerAckNote: '' })
const request = (id: number, neededOn: string) => ({ id, caseId: 1, crewAssignmentId: 1, trade: '水電', crewName: '阿明', requester: '阿明', item: `料 ${id}`, quantity: '1', neededOn, status: 'open', reply: '', photoIds: [], createdAt: `${today}T02:00:00Z` })
const waiting = (kind: string, targetId: number, extra: object = {}) => ({ kind, targetId, title: `文件 ${targetId}`, overdue: false, waitingDays: 4, ...extra })

const everyKind: Record<Exclude<TaskGroup, 'leads' | 'crewWeek' | 'samplesDue' | 'archivedReplies' | 'stopNotice' | 'resume'>, Sample[]> = {
  crewIssuesWaiting: [{ summary: { openCrewIssues: 1, waitingCrewIssues: 1 }, urgent: 1 }],
  crewIssues: [{ summary: { openCrewIssues: 3, waitingCrewIssues: 1 }, urgent: 2 }],
  crewChangeDrafts: [{ summary: { crewChangeDrafts: [4] }, urgent: 1 }],
  crewResults: [{ summary: { crewResultsToTell: [4] }, urgent: 1 }],
  crewReschedules: [{ summary: { crewReschedules: [{ ...visit(inDays(9)), wantsStartsOn: inDays(12) }] }, urgent: 1 }],
  standInAnswers: [{ summary: { standInAnswers: [{ ...visit(inDays(9)), answer: 'yes' }] }, urgent: 1 }],
  crewFixes: [
    { summary: { crewFixes: [{ issueId: 5, assignmentId: 9, trade: '水電', forTrade: '木作', state: 'reported' }, { issueId: 6, assignmentId: 9, trade: '水電', forTrade: '木作', state: 'waiting', sentOn: inDays(-1), neededOn: today }] }, urgent: 1 },
    { summary: { crewFixes: [{ issueId: 5, assignmentId: 9, trade: '水電', forTrade: '木作', state: 'waiting', sentOn: today, neededOn: inDays(5) }] }, urgent: 0 },
  ],
  crewDatesUntold: [
    { summary: { crewDatesUntold: [{ ...visit(inDays(12)), knownStartsOn: inDays(1) }] }, urgent: 1 },
    { summary: { crewDatesUntold: [{ ...visit(inDays(12)), knownStartsOn: inDays(9) }] }, urgent: 0 },
  ],
  delayRisk: [
    { summary: { delayRisks: [{ kind: 'unreported', assignmentId: 3, trade: '木作', endsOn: inDays(-2) }] }, urgent: 1 },
    { summary: { delayRisks: [{ kind: 'finishSoon', finishOn: inDays(9), workdaysLeft: 6, unfinished: 2 }] }, urgent: 0 },
  ],
  payables: [{ summary: { payablesDue: 2, payablesDueAmount: 9000, payablesDueOn: today }, urgent: 1 }],
  overduePayments: [
    { summary: { overduePaymentsCount: 2, paymentOverdueDays: 3, paymentOverdueCount: 2 }, urgent: 1 },
    { summary: { overduePaymentsCount: 1, overdueTransferReported: 1, pendingTransferReports: 1 }, urgent: 1 },
  ],
  transferReports: [{ summary: { pendingTransferReports: 2 }, urgent: 1 }],
  billing: [{ summary: { billingReady: 2, retentionDue: 1 }, urgent: 1 }],
  todos: [
    { summary: { overdueTodos: 1, todosDue: 1 }, urgent: 1 },
    { summary: { overdueTodos: 1, todosDue: 3 }, lists: { '/todos': [todo(1, inDays(-1)), todo(2, today), todo(3, today), todo(4, inDays(1)), todo(5, inDays(4))] }, urgent: 1 },
    { summary: {}, lists: { '/todos': [todo(1, inDays(1)), todo(2, inDays(4))] }, urgent: 0 },
  ],
  clientLate: [
    { summary: { clientTodos: 1, clientRemindsDue: 1, clientRemindsExpired: 1 }, urgent: 1 },
    { summary: { clientTodos: 1, clientRemindsDue: 1, quoteExpiresInDays: 1, unsentShares: 2 }, urgent: 1 },
    {
      summary: { clientTodos: 5, clientRemindsDue: 3, changeReplyOverdue: 2 },
      lists: { '/client-todos': [waiting('change_order', 1, { overdue: true, dueOn: inDays(-3) }), waiting('change_order', 2, { overdue: true, dueOn: inDays(-1) }), waiting('proposal', 3), waiting('drawing', 4), waiting('meeting', 5)] },
      urgent: 1,
    },
    { summary: { clientTodos: 1, clientRemindsDue: 1, selectionRemindsDue: 1, selectionDecisions: [decision(today)], crewReadiness: crew(inDays(20)) }, urgent: 1 },
    { summary: { clientTodos: 1, overdueClientTodos: 1 }, urgent: 0 },
  ],
  overpayments: [{ summary: { overpaymentDue: 500 }, urgent: 0 }],
  overdueDeposits: [{ summary: { overdueDeposits: 1 }, urgent: 1 }],
  drawingUpdates: [
    { summary: { unseenCrewChanges: [{ assignmentId: 3, trade: '木作', startsOn: today, sections: ['standards'] }] }, urgent: 1 },
    { summary: { unseenCrewChanges: [{ assignmentId: 3, trade: '木作', startsOn: inDays(6), sections: ['standards'] }] }, urgent: 0 },
  ],
  crewReadiness: [
    { summary: { crewReadiness: crew(inDays(1)) }, urgent: 1 },
    { summary: { crewReadiness: crew(inDays(1), 'crew') }, urgent: 1 },
    { summary: { crewReadiness: crew(inDays(6)) }, urgent: 0 },
  ],
  selectionsToOrder: [
    { summary: { selectionsToOrder: [{ name: '地磚', trade: '泥作', crewStartsOn: inDays(9), orderBy: inDays(1) }] }, urgent: 1 },
    { summary: { selectionsToOrder: [{ name: '地磚', trade: '泥作', crewStartsOn: inDays(9), orderBy: inDays(4) }] }, urgent: 0 },
    { summary: { selectionsToOrder: [{ name: '客廳 沙發', trade: '', crewStartsOn: inDays(30), orderBy: inDays(1), placement: 'furniture' }] }, urgent: 1 },
    { summary: { selectionsToOrder: [{ name: '客廳 沙發', trade: '軟裝', crewStartsOn: inDays(6), orderBy: '', placement: 'furniture' }] }, urgent: 0 },
  ],
  workOrders: [{ summary: { workOrdersQuestioned: [8] }, urgent: 1 }],
  noticeOutdated: [{ summary: { noticeOutdated: true }, urgent: 0 }],
  addedWork: [{ summary: { addedAfterDone: [{ trade: '木作', changeOrders: [2] }] }, urgent: 0 }],
  quoteCredit: [{ summary: { outdatedCreditQuotes: [6], clientTodos: 1 }, urgent: 0 }],
  unsentShares: [{ summary: { unsentShares: 1 }, urgent: 0 }],
  remind: [{ summary: { clientTodos: 4, clientRemindsDue: 4 }, urgent: 0 }],
  drawings: [{ summary: { clientTodos: 1, clientRemindsDue: 1, drawingRemindsDue: 1 }, urgent: 0 }],
  selectionsToRedo: [{ summary: { selectionsToRedo: 2 }, urgent: 1 }],
  selectionsToPrice: [{ summary: { selectionsToPrice: 1 }, urgent: 0 }],
  changeDrafts: [{ summary: { changeDrafts: [5] }, urgent: 0 }],
  changeShifts: [{ summary: { changeOrdersToShift: [5] }, urgent: 0 }],
  designSteps: [
    { summary: { designStepsDue: [{ name: '平面配置', dueOn: inDays(-1) }, { name: '施工圖', dueOn: today }, { name: '燈具', dueOn: inDays(3) }] }, urgent: 1 },
    { summary: { designStepsDue: [{ name: '施工圖', dueOn: inDays(3) }] }, urgent: 0 },
  ],
  clientItems: [{ summary: { clientTodos: 1, clientItemsDue: 1 }, urgent: 0 }],
  materialOrders: [
    { summary: { materialOrdersOverdue: 1 }, urgent: 1 },
    { summary: { materialOrdersLate: 1 }, urgent: 0 },
  ],
  crewRequests: [
    { summary: { openCrewRequests: 2, nextCrewRequest: { item: '料 1', quantity: '1', neededOn: inDays(1) } }, lists: { '/crew-requests': [request(1, inDays(1)), request(2, today)] }, urgent: 1 },
    { summary: { openCrewRequests: 1, nextCrewRequest: { item: '料 1', quantity: '1', neededOn: inDays(8) } }, urgent: 0 },
  ],
  crewReports: [{ summary: { overdueCrewReports: 1 }, urgent: 0 }],
  crewClaims: [{ summary: { pendingCrewClaims: 5 }, urgent: 0 }],
  crewPrices: [{ summary: { crewPricesBack: 1, crewPricesOpenIn: 6 }, urgent: 0 }],
  crewPayUnset: [{ summary: { crewPayUnset: [8] }, urgent: 0 }],
  crewDone: [{ summary: { crewDoneToConfirm: 1 }, urgent: 0 }],
  unpaidLabor: [{ summary: { unpaidLabor: 1, unpaidLaborAmount: 2500 }, urgent: 0 }],
  clientReplies: [{ summary: { openClientRequests: 3, openQuoteQuestions: 1, appointmentRequests: 1, listsAsked: ['cabinets'], proposalsAsked: [4], needsToReview: 2 }, urgent: 1 }],
  defectReports: [{ summary: { openDefectReports: 1 }, urgent: 1 }],
  repairs: [{ summary: { openRepairs: 1 }, urgent: 0 }],
  profitDrop: [{ summary: { profitDrop: { level: 'below_target', profit: 15000, revenue: 100000, targetPercent: 20 } }, urgent: 0 }],
  lateFinish: [{ summary: {}, extra: { finishOn: inDays(-3) }, urgent: 1 }],
  punch: [{ summary: { openPunchItems: 2 }, urgent: 0 }],
  warrantyCheckin: [
    { summary: { warrantyCheckinDue: 1 }, extra: { warranty: { startsOn: inDays(-364), endsOn: inDays(1), daysLeft: 1, status: 'expiring' } }, urgent: 1 },
    { summary: { warrantyCheckinDue: 1 }, extra: { warranty: { startsOn: inDays(-345), endsOn: inDays(20), daysLeft: 20, status: 'expiring' } }, urgent: 0 },
    { summary: {}, extra: { warranty: { startsOn: inDays(-364), endsOn: inDays(1), daysLeft: 1, status: 'expiring' } }, urgent: 0 },
  ],
  crewInsurance: [{ summary: { crewInsuranceDue: 1 }, urgent: 0 }],
  keysToCollect: [{ summary: { keysToCollect: [{ holder: { kind: 'crew', name: '王師傅' }, names: ['大門鑰匙'], quantity: 2 }] }, urgent: 0 }],
  weeklyReport: [{ summary: { weeklyReport: { due: true } }, urgent: 0 }],
  feedback: [{ summary: { feedbackDue: 1 }, urgent: 0 }],
  invoiceReady: [{ summary: { invoiceReady: 1 }, urgent: 0 }],
  permit: [{ summary: { confirmedQuoteTotal: 500000 }, extra: { needsPermit: true }, urgent: 0 }],
  depositDates: [{ summary: { depositsMissingRefundDate: 1 }, urgent: 0 }],
  changeTotal: [{ summary: { changeOrderWarning: true }, urgent: 0 }],
}

const together: Sample = {
  summary: {
    openCrewIssues: 1, waitingCrewIssues: 1, billingReady: 1, pendingCrewClaims: 12, unpaidLabor: 1, overpaymentDue: 900, clientTodos: 2, clientRemindsDue: 1, clientRemindsExpired: 1,
    openClientRequests: 2, appointmentRequests: 1, openPunchItems: 3, todosDue: 2, payablesDue: 1, payablesDueAmount: 500, payablesDueOn: today,
  },
  urgent: 6,
}

const samples = [...Object.entries(everyKind).flatMap(([kind, cases]) => cases.map((sample, index) => ({ ...sample, name: `${kind} ${index + 1}` }))), { ...together, name: '一次全來' }]

function caseOf({ name, summary, extra }: { name: string } & Pick<Sample, 'summary' | 'extra'>, index: number): Case {
  return {
    id: index + 1, name, clientName: '王大明', clientPhone: '', address: '', areaPing: 0, needsPermit: false, permitStage: '', warrantyStart: '', warrantyMonths: 12, startOn: '', finishOn: '', siteRules: '',
    offWeekdays: [0], workOnHolidays: false, extraOffDates: [], workHours: '', warranty: null, notes: '', createdAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-01T00:00:00Z',
    archivedAt: null, acceptedAt: null, acceptedBy: '', acceptanceSigned: false, summary: { ...quiet, ...summary }, ...extra,
  } as Case
}

const cases = samples.map(caseOf)

function stubApi(listed: Case[], extra: Record<string, unknown> = {}) {
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL) => {
      const url = String(input)
      const [, id, rest] = url.match(/\/api\/cases\/(\d+)(\/[a-z-]+)?$/) ?? []
      const own = listed.find((c) => c.id === Number(id))
      const body = own && !rest ? own : own ? (samples[own.id - 1]?.lists?.[rest] ?? []) : /\/api\/cases(\?|$)/.test(url) ? listed : (Object.entries({ '/day-reminders': { crews: [], appointments: [] }, ...extra }).find(([path]) => url.includes(path))?.[1] ?? [])
      return Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }))
    }),
  )
}

async function onHome(path = '/'): Promise<Record<string, number>> {
  render(<MemoryRouter initialEntries={[path]}><CaseListPage /></MemoryRouter>)
  const cards = within(await screen.findByRole('region', { name: '案件清單' })).getAllByRole('link')
  await settleEffects()
  const counts = cards.map((card) => [card.querySelector('.group__title')?.textContent, Number(/先處理 (\d+) 項/.exec(card.textContent ?? '')?.[1] ?? 0)])
  cleanup()
  return Object.fromEntries(counts)
}

async function onCasePage({ id }: Case): Promise<number> {
  render(
    <MemoryRouter initialEntries={[`/cases/${id}?tab=quotes`]}>
      <Routes>
        <Route path="/cases/:caseId" element={<CaseDetailPage />} />
      </Routes>
    </MemoryRouter>,
  )
  await settleEffects()
  const [, count] = /^(\d+) 件先處理/.exec((await screen.findByRole('button', { name: /打開/ })).textContent ?? '') ?? []
  cleanup()
  return Number(count ?? 0)
}

describe('先處理 on the case card and on the case page', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('is the same number for every kind of reminder, whatever the other cases have', async () => {
    stubApi(cases)
    const expected = Object.fromEntries(samples.map(({ name, urgent }) => [name, urgent]))
    const casePage: Record<string, number> = {}
    for (const c of cases) {
      casePage[c.name] = await onCasePage(c)
    }
    expect(casePage).toEqual(expected)
    expect(await onHome()).toEqual(expected)
  }, 60_000)

  it('stays the same when a reminder is put off until tomorrow', async () => {
    const billing = caseOf({ name: '林宅', summary: { billingReady: 1, openDefectReports: 1 } }, 500)
    const [home] = homeTasks({ cases: [billing] }, today).filter(({ group }) => group === 'billing')
    stubApi([billing], { '/task-snoozes': [{ ...itemTarget(home.task, home.items[0]), until: inDays(1) }] })
    expect([(await onHome())['林宅'], await onCasePage(billing)]).toEqual([2, 2])
  })

  it('is the same for an archived case, which does not list what is handled above the tabs', async () => {
    const archived = caseOf({ name: '舊案', summary: { overdueDeposits: 1, todosDue: 2, overdueTodos: 1, clientTodos: 1, clientRemindsDue: 1, clientRemindsExpired: 1 }, extra: { archivedAt: '2026-12-01T00:00:00Z' } }, 501)
    stubApi([archived])
    expect([(await onHome('/?archived=true'))['舊案'], await onCasePage(archived)]).toEqual([1, 1])
  })
})
