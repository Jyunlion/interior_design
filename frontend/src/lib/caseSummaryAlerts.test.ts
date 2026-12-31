import { describe, expect, it } from 'vitest'
import type { Case, CaseClientTodo, CaseSummary, CrewReadiness, CrewRequest, Todo } from '../api/types.ts'
import { clientTodosWaiting } from './attention.ts'
import { combineLines } from './caseAlertLines.ts'
import { clientTodoAlerts, crewRequestAlerts, dueTodoAlerts, mergeCaseAlerts } from './caseAlertSources.ts'
import { alertTiming, sortCaseAlerts, splitCaseAlerts, type CaseAlert } from './caseAlerts.ts'
import { caseSummaryAlerts, homeTaskAlerts } from './caseSummaryAlerts.ts'
import { todayInTaipei } from './format.ts'
import { urgentKinds } from './caseUrgency.ts'
import { caseCounts, homeTasks } from './homeTasks.ts'
import { todayTasks } from './todayTasks.ts'
import { formatDay, addDays } from './dateText.ts'
import type { TaskGroup } from './taskOrder.ts'
import { todayTaskOrder } from './taskOrder.ts'
import type { TodayFocus } from './caseFocus.ts'
import { focusCounts } from './caseFocus.ts'

const today = todayInTaipei()
const tomorrow = addDays(today, 1)

const quiet: CaseSummary = {
  confirmedQuoteTotal: 0, approvedChangeTotal: 0, pendingChangeTotal: 0, contractTotal: 0, changeOrderPercent: 0, changeOrderWarning: false, paidTotal: 0,
  overduePaymentsCount: 0, signedDocumentsCount: 0, openPunchItems: 0, pendingSelections: 0, quoteWaitingDays: null,
}

const expiringWarranty = { startsOn: '2025-01-01', endsOn: tomorrow, daysLeft: 1, status: 'expiring' } as const

function caseWith(summary: Partial<CaseSummary>, extra: Partial<Case> = {}): Case {
  return { id: 7, name: '林宅', needsPermit: false, permitStage: '', acceptedAt: null, archivedAt: null, finishOn: '', warranty: null, summary: { ...quiet, ...summary }, ...extra } as Case
}

function crew(startsOn: string, gaps: CrewReadiness['gaps']): CrewReadiness {
  return { assignmentId: 3, trade: '泥作', crewName: '阿土', startsOn, gaps }
}

const missingSelection = [crew(tomorrow, [{ kind: 'selections', names: ['客浴 地磚'], sent: true }])]

type Sample = Partial<CaseSummary>

const homeSamples: Record<Exclude<TaskGroup, 'leads' | 'crewWeek' | 'samplesDue' | 'archivedReplies' | 'stopNotice' | 'resume'>, Sample> = {
  crewIssuesWaiting: { openCrewIssues: 1, waitingCrewIssues: 1 },
  crewChangeDrafts: { crewChangeDrafts: [4] },
  crewResults: { crewResultsToTell: [4] },
  crewReschedules: { crewReschedules: [{ assignmentId: 9, trade: '水電', crewName: '阿明', startsOn: addDays(today, 4), endsOn: addDays(today, 5), wantsStartsOn: addDays(today, 11) }] },
  standInAnswers: { standInAnswers: [{ assignmentId: 11, trade: '水電', crewName: '阿土', startsOn: addDays(today, 4), endsOn: addDays(today, 5), answer: 'yes' }] },
  crewFixes: { crewFixes: [{ issueId: 5, assignmentId: 9, trade: '水電', forTrade: '木作', state: 'reported' }] },
  crewDatesUntold: { crewDatesUntold: [{ assignmentId: 10, trade: '木作', startsOn: addDays(today, 11), endsOn: addDays(today, 12), knownStartsOn: addDays(today, 2) }] },
  delayRisk: { delayRisks: [{ kind: 'unreported', assignmentId: 3, trade: '木作', endsOn: addDays(today, -2) }] },
  payables: { payablesDue: 1, payablesDueAmount: 9000, payablesDueOn: today },
  billing: { billingReady: 2, retentionDue: 1 },
  overpayments: { overpaymentDue: 500 },
  crewIssues: { openCrewIssues: 1 },
  drawingUpdates: { unseenDrawings: [{ groupId: 9, assignmentId: 3, trade: '木作', crewName: '', title: '立面圖', version: 2, startsOn: today }] as unknown as CaseSummary['unseenDrawings'] },
  crewReadiness: { crewReadiness: missingSelection },
  selectionsToOrder: { selectionsToOrder: [{ name: '地磚', trade: '泥作', crewStartsOn: addDays(today, 9), orderBy: tomorrow }] },
  unsentShares: { unsentShares: 1 },
  remind: { clientTodos: 1, clientRemindsDue: 1 },
  drawings: { clientTodos: 1, clientRemindsDue: 1, drawingRemindsDue: 1 },
  selectionsToRedo: { selectionsToRedo: 1 },
  selectionsToPrice: { selectionsToPrice: 1 },
  changeDrafts: { changeDrafts: [5] },
  changeShifts: { changeOrdersToShift: [5] },
  quoteCredit: { outdatedCreditQuotes: [6], clientTodos: 1 },
  designSteps: { designStepsDue: [{ name: '施工圖', dueOn: today }] },
  clientItems: { clientTodos: 1, clientItemsDue: 1 },
  materialOrders: { materialOrdersOverdue: 1 },
  crewClaims: { pendingCrewClaims: 1 },
  crewPrices: { crewPricesBack: 1, crewPricesOpenIn: 6 },
  workOrders: { workOrdersQuestioned: [8] },
  addedWork: { addedAfterDone: [{ trade: '木作', changeOrders: [2] }] },
  crewDone: { crewDoneToConfirm: 1 },
  crewPayUnset: { crewPayUnset: [8] },
  unpaidLabor: { unpaidLabor: 1, unpaidLaborAmount: 2500 },
  clientReplies: { openClientRequests: 1 },
  warrantyCheckin: { warrantyCheckinDue: 1 },
  crewInsurance: { crewInsuranceDue: 1 },
  weeklyReport: { weeklyReport: { due: true, lastSentOn: '2026-12-10', opened: true } },
  feedback: { feedbackDue: 1 },
  invoiceReady: { invoiceReady: 1 },
  overduePayments: { overduePaymentsCount: 1, paymentOverdueDays: 3, paymentOverdueCount: 1 },
  transferReports: { pendingTransferReports: 1 },
  clientLate: { clientTodos: 1, clientRemindsDue: 1, clientRemindsExpired: 1 },
  todos: { overdueTodos: 1, todosDue: 1 },
  crewRequests: { openCrewRequests: 1 },
  crewReports: { overdueCrewReports: 1 },
  repairs: { openRepairs: 1 },
  defectReports: { openDefectReports: 1 },
  lateFinish: {},
  punch: { openPunchItems: 2 },
  permit: { confirmedQuoteTotal: 500000 },
  overdueDeposits: { overdueDeposits: 1 },
  depositDates: { depositsMissingRefundDate: 1 },
  changeTotal: { changeOrderWarning: true },
  keysToCollect: { keysToCollect: [{ holder: { kind: 'crew', name: '王師傅' }, names: ['大門鑰匙'], quantity: 2 }] },
  noticeOutdated: { noticeOutdated: true },
  profitDrop: { profitDrop: { level: 'below_target', profit: 15000, revenue: 100000, targetPercent: 20 } },
}

const caseFields: Partial<Record<TaskGroup, Partial<Case>>> = {
  warrantyCheckin: { warranty: expiringWarranty },
  lateFinish: { finishOn: addDays(today, -3) },
  permit: { needsPermit: true },
}

const sampleCase = (group: keyof typeof homeSamples) => caseWith(homeSamples[group], caseFields[group])

const notAReminder = 'only a total or a detail of another reminder'

const flagSamples: Record<keyof CaseSummary, Sample | typeof notAReminder> = {
  confirmedQuoteTotal: notAReminder, approvedChangeTotal: notAReminder, contractTotal: notAReminder, contractTax: notAReminder, taxRate: notAReminder, changeOrderPercent: notAReminder,
  paidTotal: notAReminder, signedDocumentsCount: notAReminder, expenseTotal: notAReminder, designFeeTotal: notAReminder, designPaidTotal: notAReminder, depositsOutstanding: notAReminder,
  refundedTotal: notAReminder, overdueClientTodos: notAReminder, clientRemindsExpired: notAReminder,
  openQuoteQuestions: notAReminder, openAgreementQuestions: notAReminder, openContractQuestions: notAReminder, openSelectionQuestions: notAReminder, openDrawingQuestions: notAReminder, openMeetingQuestions: notAReminder, openSettlementQuestions: notAReminder, paymentOverdueCount: notAReminder, drawingRemindsDue: notAReminder, drawingRemindsBlocking: notAReminder, drawingsWaiting: notAReminder, unsentEdits: notAReminder, unsentSharesBlocking: notAReminder,
  selectionRemindsDue: notAReminder, outletRemindsDue: notAReminder, cabinetRemindsDue: notAReminder, lightRemindsDue: notAReminder, doorRemindsDue: notAReminder, airconRemindsDue: notAReminder, selectionDecisions: notAReminder, unpaidLaborAmount: notAReminder, unpaidLaborScheduleId: notAReminder, crewInsuranceContactIds: notAReminder, materialOrdersBlocking: notAReminder,
  payablesDueAmount: notAReminder, payablesDueOn: notAReminder, crewPricesOpenIn: notAReminder, nextCrewRequest: notAReminder, deliveriesToday: notAReminder, waitingSince: notAReminder, firstReportedMilestoneId: notAReminder, stillDesigning: notAReminder,
  pendingChangeTotal: { pendingChangeTotal: 3000, clientTodos: 1 },
  changeOrderWarning: { changeOrderWarning: true },
  overduePaymentsCount: { overduePaymentsCount: 1, paymentOverdueDays: 3, paymentOverdueCount: 1 },
  paymentOverdueDays: { overduePaymentsCount: 1, paymentOverdueDays: 3 },
  overdueTransferReported: { overdueTransferReported: 1, pendingTransferReports: 1 },
  pendingTransferReports: { pendingTransferReports: 1 },
  openPunchItems: { openPunchItems: 2 },
  pendingSelections: { pendingSelections: 1, clientTodos: 1 },
  overdueTodos: notAReminder,
  todosDue: { todosDue: 1 },
  openRepairs: { openRepairs: 1 },
  openDefectReports: { openDefectReports: 1 },
  quoteWaitingDays: { quoteWaitingDays: 5, clientTodos: 1 },
  quoteExpiresInDays: { quoteExpiresInDays: 2, clientTodos: 1 },
  changeReplyOverdue: { changeReplyOverdue: 1, clientTodos: 1 },
  clientTodos: { clientTodos: 1 },
  clientRemindsDue: homeSamples.remind,
  openClientRequests: homeSamples.clientReplies,
  appointmentRequests: { appointmentRequests: 1 },
  needsToReview: { needsToReview: 2 },
  outletsToReview: { outletsToReview: 1 },
  cabinetsToReview: { cabinetsToReview: 1 },
  lightsToReview: { lightsToReview: 1 },
  doorsToReview: { doorsToReview: 1 },
  airconsToReview: { airconsToReview: 1 },
  listsAsked: { listsAsked: ['cabinets'] },
  proposalsAsked: { proposalsAsked: [4] },
  sizesToReview: { sizesToReview: 1 },
  overdueDeposits: { overdueDeposits: 1 },
  depositsMissingRefundDate: { depositsMissingRefundDate: 1 },
  openCrewRequests: { openCrewRequests: 1 },
  openCrewIssues: homeSamples.crewIssues,
  waitingCrewIssues: homeSamples.crewIssuesWaiting,
  pendingCrewClaims: homeSamples.crewClaims,
  crewPricesBack: homeSamples.crewPrices,
  workOrdersQuestioned: homeSamples.workOrders,
  addedAfterDone: homeSamples.addedWork,
  keysToCollect: homeSamples.keysToCollect,
  noticeOutdated: homeSamples.noticeOutdated,
  profitDrop: homeSamples.profitDrop,
  overdueCrewReports: { overdueCrewReports: 1 },
  clientItemsDue: homeSamples.clientItems,
  materialOrdersOverdue: homeSamples.materialOrders,
  materialOrdersLate: { materialOrdersLate: 1 },
  overpaymentDue: homeSamples.overpayments,
  feedbackDue: homeSamples.feedback,
  weeklyReport: homeSamples.weeklyReport,
  invoiceReady: homeSamples.invoiceReady,
  unpaidLabor: homeSamples.unpaidLabor,
  crewInsuranceDue: homeSamples.crewInsurance,
  warrantyCheckinDue: notAReminder,
  crewPayUnset: homeSamples.crewPayUnset,
  crewDoneToConfirm: homeSamples.crewDone,
  delayRisks: homeSamples.delayRisk,
  crewReadiness: homeSamples.crewReadiness,
  unseenDrawings: homeSamples.drawingUpdates,
  unseenCrewChanges: { unseenCrewChanges: [{ assignmentId: 3, trade: '木作', startsOn: today, sections: ['standards'] }] },
  crewChangeDrafts: homeSamples.crewChangeDrafts,
  changeDrafts: homeSamples.changeDrafts,
  changeOrdersToShift: homeSamples.changeShifts,
  outdatedCreditQuotes: homeSamples.quoteCredit,
  crewResultsToTell: homeSamples.crewResults,
  crewReschedules: homeSamples.crewReschedules,
  standInAnswers: homeSamples.standInAnswers,
  crewFixes: homeSamples.crewFixes,
  crewDatesUntold: homeSamples.crewDatesUntold,
  selectionsToRedo: homeSamples.selectionsToRedo,
  selectionsToPrice: homeSamples.selectionsToPrice,
  selectionPrices: notAReminder,
  selectionsToOrder: homeSamples.selectionsToOrder,
  unsentShares: homeSamples.unsentShares,
  payablesDue: homeSamples.payables,
  designStepsDue: homeSamples.designSteps,
  retentionDue: { retentionDue: 1 },
  billingReady: { billingReady: 1 },
}

const likes = (alerts: CaseAlert[]) => alerts.map(({ like }) => like)
const titles = (alerts: CaseAlert[]) => alerts.map(({ title }) => title)

describe('the case page lists everything home counts', () => {
  const focuses = Object.keys(focusCounts) as TodayFocus[]

  it.each(focuses)('%s', (focus) => {
    const source = homeTaskAlerts[focus]
    if (typeof source !== 'function') {
      expect(source.notOnCasePage).not.toBe('')
      return
    }
    const c = sampleCase(focus as keyof typeof homeSamples)
    expect(focusCounts[focus](c.summary), `the sample for ${focus} does not make home list it`).toBeGreaterThan(0)
    expect(likes(caseSummaryAlerts(c, today))).toContain(focus)
  })

  it('knows every kind of row on home, with a reason for the ones it leaves out', () => {
    expect(Object.keys(homeTaskAlerts).sort()).toEqual([...todayTaskOrder].sort())
    const left = Object.entries(homeTaskAlerts).filter(([, source]) => typeof source !== 'function').map(([group]) => group)
    expect(left).toEqual(['leads', 'crewWeek', 'samplesDue', 'archivedReplies', 'stopNotice', 'resume'])
  })

  it.each(['payables', 'billing', 'overpayments', 'invoiceReady', 'todos', 'lateFinish', 'permit'] as const)('%s, which home counts in its own way', (group) => {
    expect(likes(caseSummaryAlerts(sampleCase(group), today))).toEqual([group])
  })

  it('opens the quote whose design fee credit changed and no longer says it waits for the client', () => {
    expect(likes(caseSummaryAlerts(sampleCase('quoteCredit'), today))).toEqual(['quoteCredit'])
    expect(todayTasks([sampleCase('quoteCredit')], [], today).map(({ key }) => key)).toEqual(['quoteCredit'])
    expect(clientTodosWaiting(sampleCase('quoteCredit').summary)).toBe(0)
    expect(caseSummaryAlerts(sampleCase('quoteCredit'), today)).toContainEqual(
      expect.objectContaining({ title: '設計費折抵變了，報價要更新才能簽 1 份', opens: { to: '/quotes/6?case=7' } }),
    )
  })

  it('has at least as many rows as home for a case where everything happens at once', () => {
    const c = caseWith(Object.assign({}, ...Object.values(homeSamples), homeSamples.crewIssuesWaiting, { openCrewIssues: 2 }), { warranty: expiringWarranty })
    const listed = new Set(caseSummaryAlerts(c, today).map(({ key, like }) => (key === 'waitingClient' ? 'client' : like)))
    const waiting = ['unsentShares', 'remind', 'clientLate', 'drawings', 'clientItems']
    for (const { key } of todayTasks([c], [], today)) {
      expect(listed).toContain(waiting.includes(key) ? 'client' : key)
    }
  })

  it('leaves only the kinds without a row on the case page out of the count on the case card', () => {
    const counted = Object.keys(homeSamples).filter((group) => {
      const { urgent, waiting, later } = caseCounts(sampleCase(group as keyof typeof homeSamples), today)
      return urgent + waiting + later > 0
    })
    const withRow = Object.entries(homeTaskAlerts).filter(([, source]) => typeof source === 'function').map(([group]) => group)
    expect(counted.sort()).toEqual(withRow.sort())
  })

  it.each(Object.entries(flagSamples).filter(([, sample]) => sample !== notAReminder))('home and the case page both show %s', (field, sample) => {
    const c = caseWith(sample as Sample)
    const loadedForAllCases = ['todosDue', 'overpaymentDue', 'payablesDue'].includes(field)
    expect(homeTasks({ cases: [c] }, today).length + clientTodosWaiting(c.summary) > 0 || loadedForAllCases).toBe(true)
    expect(caseSummaryAlerts(c, today)).not.toEqual([])
  })

  it('warns when the planned finish day has passed', () => {
    const [row] = caseSummaryAlerts(caseWith({}, { finishOn: addDays(today, -3) }), today)
    expect([row.title, alertTiming(row, today)]).toEqual(['超過預計完工日', '逾期 3 天'])
  })

  it('says nothing about a quiet case, and leaves out rows whose section an archived case does not show', () => {
    expect(caseSummaryAlerts(caseWith({}), today)).toEqual([])
    expect(caseSummaryAlerts(caseWith({ clientTodos: 2, openCrewRequests: 1, pendingCrewClaims: 1, todosDue: 1 }, { archivedAt: '2026-01-01' }), today)).toEqual([])
  })
})

describe('questions about the settlement', () => {
  it('opens the settlement and is not counted again as a change', () => {
    const c = caseWith({ openClientRequests: 2, openSettlementQuestions: 1 })
    const asked = caseSummaryAlerts(c, today).filter(({ key }) => key.startsWith('clientRequests-'))
    expect(asked.map(({ title, opens }) => ({ title, opens }))).toEqual([
      { title: '業主對結算單的提問 1 項', opens: { to: `/cases/${c.id}/settlement` } },
      { title: '業主提問或調整 1 項', opens: { tab: 'changes' } },
    ])
  })
})

describe('what can be billed now', () => {
  it('counts retention in the same row', () => {
    const [row] = caseSummaryAlerts(sampleCase('billing'), today)
    expect(row).toMatchObject({ title: '可以請款 3 期', note: '含保留款 1 筆', opens: { to: '/cases/7?tab=payments#billing-due' } })
    expect(titles(caseSummaryAlerts(caseWith({ retentionDue: 1 }), today))).toEqual(['保留款可以請款了 1 筆'])
  })
})

describe('crews entering soon', () => {
  it('names the first crew and leaves the ones after seven days to the schedule', () => {
    const later = crew(addDays(today, 8), [{ kind: 'crew', sent: true }])
    const [row] = caseSummaryAlerts(caseWith({ crewReadiness: [...missingSelection, later] }), today)
    expect(row).toMatchObject({ title: '進場前還缺東西', siteDay: tomorrow, dueOn: tomorrow })
    expect(row.note).toContain('還缺 1 項選材')
    expect(alertTiming(row, today)).toBe('明天進場')
    expect(row.note).not.toContain('另有')
    expect(caseSummaryAlerts(caseWith({ crewReadiness: [later] }), today)).toEqual([])
  })

  it('still says a crew coming tomorrow has not confirmed, which home lists under tomorrow', () => {
    const c = caseWith({ crewReadiness: [crew(tomorrow, [{ kind: 'crew', sent: true }])] })
    expect(focusCounts.crewReadiness(c.summary)).toBe(0)
    expect(likes(caseSummaryAlerts(c, today))).toEqual(['crewReadiness'])
  })
})

describe('one ranking for home and the case page', () => {
  const working = { unseenCrewChanges: [{ assignmentId: 3, trade: '木作', startsOn: addDays(today, -1), sections: ['standards'] }] } as unknown as Sample
  const enteredWithoutOrder: Sample = { selectionsToOrder: [{ name: '地磚', trade: '泥作', crewStartsOn: addDays(today, -4), orderBy: '' }] }
  const merged = (alerts: CaseAlert[]) => alerts.filter(({ key }) => key !== 'waitingClient')

  it('leads with who enters tomorrow, then people on site doing the wrong thing, then what is due today and tomorrow, then money', () => {
    const c = caseWith({ ...working, ...enteredWithoutOrder, ...homeSamples.billing, ...homeSamples.payables, ...homeSamples.designSteps, ...homeSamples.crewClaims, crewReadiness: missingSelection })
    const { all, shown, folded, foldedUrgent } = splitCaseAlerts(caseSummaryAlerts(c, today), urgentKinds(c, today), today)
    expect(likes(all)).toEqual(['crewReadiness', 'drawingUpdates', 'selectionsToOrder', 'designSteps', 'payables', 'billing', 'crewClaims'])
    expect(shown).toHaveLength(3)
    expect(likes(folded)).toEqual(['designSteps', 'payables', 'billing', 'crewClaims'])
    expect(foldedUrgent).toBe(3)
    expect(caseCounts(c, today).urgent).toBe(6)
  })

  it.each(Object.keys(homeSamples) as (keyof typeof homeSamples)[])('shows a row that comes first for every kind that is counted first (%s)', (group) => {
    const c = sampleCase(group)
    const urgent = urgentKinds(c, today)
    const { shown, foldedUrgent } = splitCaseAlerts(caseSummaryAlerts(c, today), urgent, today)
    expect(foldedUrgent).toBe(0)
    expect(likes(shown)).toEqual(expect.arrayContaining(urgent))
  })

  it('puts the same things in the same order on both pages when everything happens at once', () => {
    const everything = Object.assign({}, ...Object.values(homeSamples), working, enteredWithoutOrder) as Sample
    const c = caseWith(everything, { warranty: expiringWarranty })
    const onCasePage = likes(sortCaseAlerts(merged(caseSummaryAlerts(c, today)), today))
    const atHome = homeTasks({ cases: [c] }, today).map(({ group }) => group).filter((group) => onCasePage.includes(group))
    const alsoHome = onCasePage.filter((group) => group && atHome.includes(group))
    expect(atHome.length).toBeGreaterThan(20)
    expect(alsoHome).toEqual(atHome)
  })

  it('opens the visit a crew wants to move and says when it was planned', () => {
    const [row] = caseSummaryAlerts(caseWith({ ...homeSamples.crewReschedules, waitingSince: { crewReschedules: addDays(today, -3) } }), today)
    expect(alertTiming(row, today)).toBe(`${formatDay(addDays(today, 4))}前`)
    expect(row).toMatchObject({ like: 'crewReschedules', opens: { to: '/cases/7?tab=schedule#schedule-9' }, dueOn: addDays(today, 4) })
    expect(row.title).toMatch(/^水電 阿明 要改期：/)
  })

  it('counts everything that goes wrong on site as urgent when three rows cannot hold it', () => {
    const kinds: TaskGroup[] = ['crewReadiness', 'drawingUpdates', 'selectionsToOrder', 'crewRequests', 'crewReschedules', 'crewDatesUntold']
    const site = (like: TaskGroup): CaseAlert => ({ key: like, title: '', opens: { to: '/' }, like, siteDay: today })
    const { shown, folded, foldedUrgent } = splitCaseAlerts([...kinds.map(site), ...['a', 'b'].map((key) => ({ key, title: '', opens: { to: '/' } }))], kinds, today)
    expect(shown).toHaveLength(3)
    expect(folded).toHaveLength(5)
    expect(foldedUrgent).toBe(3)
  })
})

describe('summary rows and the sections that load later', () => {
  const waiting = { kind: 'quote', targetId: 1, title: '第 1 版', overdue: false, waitingDays: 4 } as CaseClientTodo

  it('stand in until the section reports its own rows', () => {
    const rows = caseSummaryAlerts(caseWith({ clientTodos: 1, clientRemindsDue: 1, openCrewRequests: 1 }), today)
    expect(titles(mergeCaseAlerts(rows, { 'waiting-client': [] }))).toEqual(['等業主處理 1 件', '師傅要的東西 1 項'])
    expect(titles(mergeCaseAlerts(rows, { 'waiting-client': clientTodoAlerts([waiting]) }))).toEqual(['師傅要的東西 1 項', '等業主確認報價'])
  })
})

describe('combineLines', () => {
  const todo = (id: number, title: string, days: number) => ({ id, title, dueOn: addDays(today, days), forClient: false, doneAt: null }) as Todo
  const request = (id: number, item: string, days: number) => ({ id, item, quantity: '2 支', status: 'open', neededOn: addDays(today, days), trade: '泥作', requester: '阿土' }) as CrewRequest

  it('puts ten to-dos with the same name in one row dated by the first', () => {
    const rows = combineLines(dueTodoAlerts(Array.from({ length: 10 }, (_, i) => todo(i, '矽利康', (i % 5) - 1)), today), today)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ title: '待辦：矽利康 10 件', note: '2 件逾期', opens: { section: 'case-todos' } })
    expect(alertTiming(rows[0], today)).toBe('逾期 1 天')
  })

  it('leaves a few different lines alone and combines four or more', () => {
    const few = [todo(1, '訂燈具', 3), todo(2, '約管委會', 0), todo(3, '問花色', 1)]
    expect(combineLines(dueTodoAlerts(few, today), today)).toHaveLength(3)
    expect(combineLines(dueTodoAlerts([...few, todo(4, '付停車費', 2)], today), today)).toMatchObject([{ title: '待辦 4 件', note: '約管委會、問花色等', dueOn: today }])
  })

  it('keeps kinds apart, and says who asked', () => {
    const rows = combineLines([...dueTodoAlerts([todo(1, '矽利康', 1)], today), ...crewRequestAlerts([request(1, '矽利康', 1), request(2, '矽利康', 6)])], today)
    expect(rows).toMatchObject([{ title: '待辦：矽利康' }, { title: '師傅要的：矽利康 2 件', note: '泥作 阿土', dueOn: tomorrow }])
  })

  it('combines documents waiting for the same answer and shows the longest wait', () => {
    const order = (targetId: number, waitingDays: number) => ({ kind: 'change_order', targetId, title: `追加 ${targetId}`, overdue: false, waitingDays }) as CaseClientTodo
    const [row] = combineLines(clientTodoAlerts([order(1, 2), order(2, 9)]), today)
    expect([row.title, row.note, alertTiming(row, today)]).toEqual(['等業主簽變更單 2 件', '追加 1、追加 2', '已等 9 天'])
  })

  it('never combines money or a standstill', () => {
    const rows = caseSummaryAlerts(caseWith({ ...homeSamples.billing, ...homeSamples.unpaidLabor, ...homeSamples.crewIssuesWaiting }), today)
    expect(combineLines(rows, today)).toEqual(rows)
  })
})

describe('the weekly update', () => {
  it('says when the last one was sent and whether it was seen', () => {
    const lineOf = (weeklyReport: CaseSummary['weeklyReport']) => caseSummaryAlerts(caseWith({ weeklyReport }), today).map(({ title, note, opens }) => [title, note, opens])
    expect(lineOf({ due: true, lastSentOn: '2026-12-10', opened: true })).toEqual([['本週進度還沒傳', '上次 12/10（四）傳，業主看過了', { to: '/cases/7/weekly' }]])
    expect(lineOf({ due: true })).toEqual([['本週進度還沒傳', undefined, { to: '/cases/7/weekly' }]])
    expect(lineOf({ lastSentOn: '2026-12-10' })).toEqual([])
  })
})
