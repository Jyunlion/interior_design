import type { BorrowedDue, Case, CaseSummary, OpenOverpayment, Payable, StaleLead, StopNotice, Todo } from '../api/types.ts'
import { caseStage, designStepsText, expiryLabel, waitingClientAnchor } from './attention.ts'
import { clientItemsAnchor } from './clientItems.ts'
import { itemSizesPath } from './itemSizes.ts'
import { openRequestTab } from './clientRequests.ts'
import { caseFeedbackAnchor } from './clientFeedback.ts'
import { addDays, formatDay, formatDayRange, scheduleAnchor, schedulePath } from './schedule.ts'
import { formatMoney, todayInTaipei } from './format.ts'
import { noticeStatus, unconfirmedResumeCrews, unsentCases } from './stopNotices.ts'
import { unsentDetail, unsentInSummaries, unsentTitle } from './unsentShares.ts'
import { warrantyCheckinAnchor } from './warranty.ts'
import { caseTodosAnchor, daysBetween, dueLabel } from './todos.ts'
import { leadsPath, leadTitle } from './leads.ts'
import { billingDuePath, transferReportPath } from './billingTrigger.ts'
import { quotePath } from './quoteLinks.ts'
import { borrowedPath } from './borrowedPath.ts'
import { type ListKind, listPath } from './clientList.ts'
import { delayRiskAnchor, delayRiskCount, delayRiskSummary } from './delayRisk.ts'
import { profitDropText } from './caseProfit.ts'
import { caseMarginPath } from './expenses.ts'
import { rescheduleAsks, rescheduleText, untoldDates, untoldText } from './crewDatesPending.ts'
import { standInAnswersFirst, standInAnswersText } from './standInAnswers.ts'
import { standInPath } from './standInPath.ts'
import { crewWeekPath } from './crewWeek.ts'
import { crewIssuesPath, otherOpenCrewIssues, waitingCrewIssues } from './crewIssues.ts'
import { crewClaimsAnchor } from './crewClaims.ts'
import { crewPricesAnchor } from './crewPrices.ts'
import { crewRequestsAnchor, requestSummary } from './crewRequests.ts'
import { permitNotice } from './permit.ts'
import { finishOverdueDays } from './plannedDates.ts'
import { homeReadiness, readinessCaseList, readinessCovers, readinessDetail, readinessPath } from './crewReadiness.ts'
import { materialOrderAlertCount, materialOrdersAnchor, materialOrdersPagePath } from './materialOrders.ts'
import { dueDecisionText } from './selectionDecisions.ts'
import { dueSelectionTiming, dueSelectionTitle, selectionOrdersPath } from './selectionOrders.ts'
import { clientRefundsPath } from './settlement.ts'
import { selectionPricesLabel, selectionPricesPath } from './selectionPrices.ts'
import { unseenChangesPath, unseenChangesText, unseenCrewCount, unseenCrewsLabel } from './drawingUpdates.ts'

export type TodayFocus = 'crewIssuesWaiting' | 'crewChangeDrafts' | 'crewResults' | 'crewReschedules' | 'standInAnswers' | 'crewDatesUntold' | 'unsentShares' | 'selectionsToRedo' | 'selectionsToPrice' | 'changeDrafts' | 'quoteCredit' | 'crewIssues' | 'drawingUpdates' | 'delayRisk' | 'crewReadiness' | 'warrantyCheckin' | 'remind' | 'drawings' | 'crewClaims' | 'crewPrices' | 'workOrders' | 'addedWork' | 'unpaidLabor' | 'clientReplies' | 'clientItems' | 'materialOrders' | 'feedback' | 'weeklyReport' | 'crewInsurance' | 'crewDone' | 'designSteps' | 'selectionsToOrder' | 'overduePayments' | 'transferReports' | 'clientLate' | 'crewRequests' | 'crewReports' | 'repairs' | 'defectReports' | 'punch' | 'overdueDeposits' | 'depositDates' | 'changeTotal' | 'profitDrop'

export type TodayTask = {
  key: 'billing' | 'payables' | 'overpayments' | 'invoiceReady' | 'leads' | 'crewWeek' | 'samplesDue' | 'todos' | 'lateFinish' | 'permit' | `stopNotice-${number}` | `resume-${number}` | TodayFocus
  label: string
  detail: string
  to?: string
}

export type TaskGroup = 'billing' | 'payables' | 'overpayments' | 'invoiceReady' | 'leads' | 'crewWeek' | 'samplesDue' | 'todos' | 'lateFinish' | 'permit' | 'stopNotice' | 'resume' | TodayFocus

export const todayTaskOrder: readonly TaskGroup[] = [
  'crewIssuesWaiting',
  'crewChangeDrafts',
  'crewResults',
  'crewReschedules',
  'standInAnswers',
  'crewDatesUntold',
  'delayRisk',
  'payables',
  'overduePayments',
  'transferReports',
  'billing',
  'todos',
  'clientLate',
  'overpayments',
  'overdueDeposits',
  'crewIssues',
  'drawingUpdates',
  'crewReadiness',
  'selectionsToOrder',
  'workOrders',
  'addedWork',
  'crewWeek',
  'quoteCredit',
  'unsentShares',
  'remind',
  'drawings',
  'selectionsToRedo',
  'selectionsToPrice',
  'changeDrafts',
  'designSteps',
  'leads',
  'clientItems',
  'materialOrders',
  'crewRequests',
  'crewReports',
  'crewClaims',
  'crewPrices',
  'crewDone',
  'unpaidLabor',
  'clientReplies',
  'defectReports',
  'repairs',
  'profitDrop',
  'stopNotice',
  'resume',
  'lateFinish',
  'punch',
  'warrantyCheckin',
  'crewInsurance',
  'weeklyReport',
  'feedback',
  'invoiceReady',
  'permit',
  'samplesDue',
  'depositDates',
  'changeTotal',
]

export function taskGroup(key: TodayTask['key']): TaskGroup {
  if (key.startsWith('stopNotice-')) {
    return 'stopNotice'
  }
  return key.startsWith('resume-') ? 'resume' : (key as TaskGroup)
}

function taskRank(task: TodayTask): number {
  return todayTaskOrder.indexOf(taskGroup(task.key))
}

type CaseCount = { c: Case; count: number }

function countsBy(cases: Case[], count: (summary: CaseSummary) => number): CaseCount[] {
  return cases.map((c) => ({ c, count: count(c.summary) })).filter((entry) => entry.count > 0)
}

function total(entries: CaseCount[]): number {
  return entries.reduce((sum, entry) => sum + entry.count, 0)
}

export function caseNames(cases: Pick<Case, 'name'>[], unit = '案'): string {
  const names = cases.map((c) => c.name)
  return names.length > 2 ? `${names.slice(0, 2).join('、')} 等 ${names.length} ${unit}` : names.join('、')
}

export function clientReplyCount(summary: CaseSummary): number {
  return (summary.listsAsked?.length ?? 0) + (summary.proposalsAsked?.length ?? 0) + (summary.openClientRequests ?? 0) + (summary.appointmentRequests ?? 0) + (summary.needsToReview ?? 0) + (summary.outletsToReview ?? 0) + (summary.cabinetsToReview ?? 0) + (summary.lightsToReview ?? 0) + (summary.sizesToReview ?? 0)
}

export function crewClaimCount(summary: CaseSummary): number {
  return summary.pendingCrewClaims ?? 0
}

export function clientItemsDueCount(summary: CaseSummary): number {
  return summary.clientItemsDue ?? 0
}

export function remindCount(summary: CaseSummary): number {
  const selections = readinessCovers(summary, 'selections') ? (summary.selectionRemindsDue ?? 0) : 0
  const outlets = readinessCovers(summary, 'outlets') ? (summary.outletRemindsDue ?? 0) : 0
  const cabinets = readinessCovers(summary, 'cabinets') ? (summary.cabinetRemindsDue ?? 0) : 0
  const lights = readinessCovers(summary, 'lights') ? (summary.lightRemindsDue ?? 0) : 0
  return Math.max(0, (summary.clientRemindsDue ?? 0) - (summary.drawingRemindsDue ?? 0) - selections - outlets - cabinets - lights)
}

function transferReportCount(summary: CaseSummary): number {
  return Math.max(summary.pendingTransferReports ?? 0, summary.overdueTransferReported ?? 0)
}

function overduePaymentCount(summary: CaseSummary): number {
  return summary.paymentOverdueDays ? Math.max(1, summary.paymentOverdueCount ?? 0) : 0
}

function unreportedCrewCount(summary: CaseSummary): number {
  return (summary.delayRisks ?? []).some((risk) => risk.kind === 'unreported') ? 0 : (summary.overdueCrewReports ?? 0)
}

function clientDeadlines(summary: CaseSummary, today: string): { count: number; text: string }[] {
  const expired = summary.clientRemindsExpired ?? 0
  const lateChanges = summary.changeReplyOverdue ?? 0
  const quoteLeft = summary.outdatedCreditQuotes?.length ? null : (summary.quoteExpiresInDays ?? null)
  const decideBy = summary.selectionDecisions?.[0]?.by
  const decideNow = Boolean(decideBy) && (decideBy ?? '') <= addDays(today, 1)
  const decision = decideNow ? decisionsToRemind(summary, today) : ''
  return [
    { count: expired, text: `${expired} 份已過期，先延長期限` },
    { count: lateChanges, text: `變更單超過回覆期限 ${lateChanges} 張` },
    { count: quoteLeft !== null && quoteLeft <= 1 ? 1 : 0, text: expiryLabel('報價', quoteLeft ?? 0) },
    { count: decision ? 1 : 0, text: decision },
  ].filter(({ count }) => count > 0)
}

export function clientLateCount(summary: CaseSummary, today = todayInTaipei()): number {
  return Math.min(remindCount(summary), clientDeadlines(summary, today).reduce((sum, { count }) => sum + count, 0))
}

function laterDecisions(summary: CaseSummary, today: string): string {
  return clientDeadlines(summary, today).some(({ text }) => text === decisionsToRemind(summary, today)) ? '' : decisionsToRemind(summary, today)
}

function decisionsToRemind(summary: CaseSummary, today: string): string {
  return summary.selectionRemindsDue && !readinessCovers(summary, 'selections') ? dueDecisionText(summary.selectionDecisions, today) : ''
}

function drawingsWaitingText(drawings: CaseCount[]): string {
  const waiting = drawings.reduce((sum, { c }) => sum + (c.summary.drawingsWaiting ?? 0), 0)
  return waiting > total(drawings) ? `・共 ${waiting} 份在等業主` : ''
}

export function drawingRemindCount(summary: CaseSummary): number {
  return Math.max(0, (summary.drawingRemindsDue ?? 0) - (summary.drawingRemindsBlocking ?? 0))
}

export function materialChaseCount(summary: CaseSummary): number {
  return Math.max(0, materialOrderAlertCount(summary) - (summary.materialOrdersBlocking ?? 0))
}

export function unpaidLaborCount(summary: CaseSummary): number {
  return summary.unpaidLabor ?? 0
}

export function feedbackDueCount(summary: CaseSummary): number {
  return summary.feedbackDue ?? 0
}

export function warrantyCheckinDueCount(summary: CaseSummary): number {
  return summary.warrantyCheckinDue ?? 0
}

export function crewInsuranceDueCount(summary: CaseSummary): number {
  return summary.crewInsuranceDue ?? 0
}

export function designStepsDueCount(summary: CaseSummary): number {
  return summary.designStepsDue?.length ?? 0
}

export function selectionsToOrderCount(summary: CaseSummary): number {
  return summary.selectionsToOrder?.length ?? 0
}

export function crewDoneToConfirmCount(summary: CaseSummary): number {
  return summary.crewDoneToConfirm ?? 0
}

function unpaidLaborPath(c: Case): string {
  const path = `/cases/${c.id}?tab=schedule`
  return c.summary.unpaidLabor === 1 && c.summary.unpaidLaborScheduleId ? `${path}#${scheduleAnchor(c.summary.unpaidLaborScheduleId)}` : path
}

function clientReplyPath({ id, summary }: Case): string {
  if (summary.appointmentRequests) {
    return `/cases/${id}?tab=schedule`
  }
  if (summary.openClientRequests) {
    return `/cases/${id}?tab=${openRequestTab(summary)}`
  }
  if (summary.listsAsked?.length) {
    return listPath(summary.listsAsked[0], id)
  }
  if (summary.proposalsAsked?.length) {
    return `/proposals/${summary.proposalsAsked[0]}`
  }
  const listReplies: [ListKind, number | undefined][] = [
    ['needs', summary.needsToReview],
    ['outlets', summary.outletsToReview],
    ['cabinets', summary.cabinetsToReview],
    ['lights', summary.lightsToReview],
  ]
  const replied = listReplies.find(([, count]) => count)
  if (replied) {
    return listPath(replied[0], id)
  }
  return summary.sizesToReview ? itemSizesPath(id) : `/cases/${id}?tab=${openRequestTab(summary)}`
}

function changeOrderPath(orderIds: number[] | undefined, fallback: string): string {
  return orderIds?.length === 1 ? `/change-orders/${orderIds[0]}` : fallback
}

function standInAnswersPath({ id, summary }: Case): string {
  const [first] = standInAnswersFirst(summary)
  return first ? standInPath(first.assignmentId) : `/cases/${id}?tab=schedule`
}

const singleCasePaths: Record<TodayFocus, (c: Case) => string> = {
  crewIssuesWaiting: (c) => crewIssuesPath(c.id),
  crewIssues: (c) => crewIssuesPath(c.id),
  drawingUpdates: (c) => unseenChangesPath(c.id, c.summary),
  crewChangeDrafts: (c) => changeOrderPath(c.summary.crewChangeDrafts, crewIssuesPath(c.id)),
  crewResults: (c) => changeOrderPath(c.summary.crewResultsToTell, crewIssuesPath(c.id)),
  crewReschedules: (c) => schedulePath(c.id, rescheduleAsks(c.summary, todayInTaipei())[0]?.assignmentId ?? 0),
  standInAnswers: standInAnswersPath,
  crewDatesUntold: (c) => schedulePath(c.id, untoldDates(c.summary, todayInTaipei())[0]?.assignmentId ?? 0),
  unsentShares: (c) => `/cases/${c.id}#${waitingClientAnchor}`,
  selectionsToRedo: (c) => `/cases/${c.id}?tab=selections`,
  selectionsToPrice: selectionPricesPath,
  changeDrafts: (c) => changeOrderPath(c.summary.changeDrafts, `/cases/${c.id}?tab=changes`),
  quoteCredit: (c) => (c.summary.outdatedCreditQuotes?.length === 1 ? quotePath(c.summary.outdatedCreditQuotes[0], c.id) : `/cases/${c.id}?tab=quotes`),
  delayRisk: (c) => `/cases/${c.id}?tab=schedule#${delayRiskAnchor}`,
  crewReadiness: (c) => readinessPath(c.id, homeReadiness(c.summary)),
  warrantyCheckin: (c) => `/cases/${c.id}#${warrantyCheckinAnchor}`,
  remind: (c) => `/cases/${c.id}#${waitingClientAnchor}`,
  drawings: (c) => `/cases/${c.id}?tab=documents`,
  crewClaims: (c) => `/cases/${c.id}?tab=expenses#${crewClaimsAnchor}`,
  crewPrices: (c) => (c.summary.crewPricesOpenIn ? `${quotePath(c.summary.crewPricesOpenIn, c.id)}#${crewPricesAnchor}` : `/cases/${c.id}?tab=quotes`),
  workOrders: (c) => `/cases/${c.id}?tab=schedule#${scheduleAnchor(c.summary.workOrdersQuestioned?.[0] ?? 0)}`,
  addedWork: (c) => `/cases/${c.id}?tab=schedule`,
  unpaidLabor: unpaidLaborPath,
  weeklyReport: (c) => `/cases/${c.id}/weekly`,
  feedback: (c) => `/cases/${c.id}?tab=punch#${caseFeedbackAnchor}`,
  clientReplies: clientReplyPath,
  clientItems: (c) => `/cases/${c.id}?tab=selections#${clientItemsAnchor}`,
  materialOrders: (c) => `/cases/${c.id}?tab=selections#${materialOrdersAnchor}`,
  crewInsurance: (c) => `/cases/${c.id}?tab=schedule`,
  crewDone: (c) => `/cases/${c.id}?tab=schedule`,
  designSteps: (c) => `/cases/${c.id}?tab=design-steps`,
  selectionsToOrder: (c) => selectionOrdersPath(c.id),
  overduePayments: (c) => `/cases/${c.id}?tab=payments`,
  transferReports: transferReportPath,
  clientLate: (c) => `/cases/${c.id}#${waitingClientAnchor}`,
  crewRequests: (c) => `/cases/${c.id}#${crewRequestsAnchor}`,
  crewReports: (c) => `/cases/${c.id}?tab=schedule`,
  defectReports: (c) => `/cases/${c.id}?tab=punch`,
  repairs: (c) => `/cases/${c.id}?tab=punch`,
  punch: (c) => `/cases/${c.id}?tab=punch`,
  overdueDeposits: (c) => `/cases/${c.id}?tab=deposits`,
  depositDates: (c) => `/cases/${c.id}?tab=deposits`,
  changeTotal: (c) => `/cases/${c.id}?tab=changes`,
  profitDrop: (c) => caseMarginPath(c.id, false),
}

export function focusPath(c: Case, focus: TodayFocus): string {
  return singleCasePaths[focus](c)
}

export const focusCounts: Record<TodayFocus, (summary: CaseSummary, today?: string) => number> = {
  crewIssuesWaiting: waitingCrewIssues,
  crewIssues: otherOpenCrewIssues,
  drawingUpdates: unseenCrewCount,
  crewChangeDrafts: (summary) => summary.crewChangeDrafts?.length ?? 0,
  crewResults: (summary) => summary.crewResultsToTell?.length ?? 0,
  crewReschedules: (summary) => summary.crewReschedules?.length ?? 0,
  standInAnswers: (summary) => summary.standInAnswers?.length ?? 0,
  crewDatesUntold: (summary, today = todayInTaipei()) => untoldDates(summary, today).length,
  unsentShares: (summary) => summary.unsentShares ?? 0,
  selectionsToRedo: (summary) => summary.selectionsToRedo ?? 0,
  selectionsToPrice: (summary) => summary.selectionsToPrice ?? 0,
  changeDrafts: (summary) => summary.changeDrafts?.length ?? 0,
  quoteCredit: (summary) => summary.outdatedCreditQuotes?.length ?? 0,
  delayRisk: delayRiskCount,
  crewReadiness: (summary, today) => homeReadiness(summary, today).length,
  warrantyCheckin: warrantyCheckinDueCount,
  remind: (summary, today) => remindCount(summary) - clientLateCount(summary, today),
  drawings: drawingRemindCount,
  crewClaims: crewClaimCount,
  crewPrices: (summary) => summary.crewPricesBack ?? 0,
  workOrders: (summary) => summary.workOrdersQuestioned?.length ?? 0,
  addedWork: (summary) => summary.addedAfterDone?.length ?? 0,
  unpaidLabor: unpaidLaborCount,
  weeklyReport: ({ weeklyReport }) => (weeklyReport?.due ? 1 : 0),
  feedback: feedbackDueCount,
  clientReplies: clientReplyCount,
  clientItems: clientItemsDueCount,
  materialOrders: materialChaseCount,
  crewInsurance: crewInsuranceDueCount,
  crewDone: crewDoneToConfirmCount,
  designSteps: designStepsDueCount,
  selectionsToOrder: selectionsToOrderCount,
  overduePayments: overduePaymentCount,
  transferReports: transferReportCount,
  clientLate: clientLateCount,
  crewRequests: (summary) => summary.openCrewRequests ?? 0,
  crewReports: unreportedCrewCount,
  defectReports: (summary) => summary.openDefectReports ?? 0,
  repairs: (summary) => summary.openRepairs ?? 0,
  punch: (summary) => summary.openPunchItems,
  overdueDeposits: (summary) => summary.overdueDeposits ?? 0,
  depositDates: (summary) => summary.depositsMissingRefundDate ?? 0,
  changeTotal: (summary) => (summary.changeOrderWarning ? 1 : 0),
  profitDrop: (summary) => (summary.profitDrop ? 1 : 0),
}

export const focusLabels: Record<TodayFocus, string> = {
  crewIssuesWaiting: '師傅停下來等你回覆',
  crewIssues: '師傅回報現場問題',
  drawingUpdates: '圖面或施工內容改了，師傅還沒看過',
  crewChangeDrafts: '草稿還沒傳給業主，師傅停工中',
  crewResults: '業主已回覆，還沒告訴師傅',
  crewReschedules: '師傅要改期',
  standInAnswers: '師傅回覆能不能來',
  crewDatesUntold: '改了日期，還沒告訴師傅',
  unsentShares: '連結或修改還沒傳給業主',
  selectionsToRedo: '業主都不喜歡，要補新選項',
  selectionsToPrice: '業主選的有價差，還沒處理',
  changeDrafts: '變更單草稿還沒傳給業主',
  quoteCredit: '設計費折抵變了，報價要更新才能簽',
  delayRisk: '可能延誤',
  crewReadiness: '進場前還缺東西',
  warrantyCheckin: '保固快到期',
  remind: '該提醒業主',
  drawings: '圖面該提醒業主確認',
  crewClaims: '師傅請款待核對',
  crewPrices: '師傅報價回來了',
  workOrders: '師傅說發包單不對',
  addedWork: '做完又追加，還沒排師傅',
  unpaidLabor: '點工還沒記工資',
  weeklyReport: '本週進度還沒傳',
  feedback: '驗收滿 7 天還沒留回饋',
  clientReplies: '業主回覆待看',
  clientItems: '業主自備品快到期',
  materialOrders: '材料到貨要追',
  crewInsurance: '師傅意外險快到期',
  crewDone: '師傅完工待確認',
  designSteps: '設計步驟到期',
  selectionsToOrder: '選材該下訂',
  overduePayments: '請款逾期',
  transferReports: '業主已回報匯款，待確認',
  clientLate: '業主的期限到了',
  crewRequests: '師傅要的東西',
  crewReports: '師傅沒回報完工',
  defectReports: '業主圈了要修的地方',
  repairs: '業主報修',
  punch: '驗收缺失',
  overdueDeposits: '押金到期未退',
  depositDates: '押金未填退還日',
  changeTotal: '追加減已超過原報價 20%',
  profitDrop: '預估毛利變低',
}

function caseTask(key: TodayFocus, entries: CaseCount[], label: string, suffix = ''): TodayTask {
  const cases = entries.map((entry) => entry.c)
  const detail = caseNames(cases) + suffix
  return cases.length === 1 ? { key, label, detail, to: singleCasePaths[key](cases[0]) } : { key, label, detail }
}

const countedTasks = ['crewIssuesWaiting', 'crewChangeDrafts', 'crewResults', 'crewIssues', 'selectionsToRedo', 'selectionsToPrice', 'changeDrafts', 'quoteCredit', 'transferReports', 'crewPrices', 'workOrders', 'addedWork', 'crewReports', 'defectReports', 'repairs', 'punch', 'overdueDeposits', 'depositDates'] as const

const focusUnits: Record<Exclude<TodayFocus, 'delayRisk' | 'crewReadiness' | 'warrantyCheckin' | 'remind' | 'clientReplies' | 'materialOrders' | 'feedback' | 'weeklyReport' | 'designSteps' | 'selectionsToOrder' | 'clientLate' | 'changeTotal' | 'profitDrop'>, string> = {
  crewIssuesWaiting: '件',
  crewIssues: '件',
  drawingUpdates: '組',
  crewChangeDrafts: '張',
  crewResults: '件',
  crewReschedules: '組',
  standInAnswers: '位',
  crewDatesUntold: '組',
  unsentShares: '份',
  selectionsToRedo: '項',
  selectionsToPrice: '項',
  changeDrafts: '張',
  quoteCredit: '份',
  drawings: '份',
  crewClaims: '筆',
  crewPrices: '份',
  workOrders: '份',
  addedWork: '項',
  unpaidLabor: '位',
  clientItems: '項',
  crewInsurance: '位',
  crewDone: '項',
  overduePayments: '筆',
  transferReports: '筆',
  crewRequests: '項',
  crewReports: '組',
  defectReports: '處',
  repairs: '項',
  punch: '項',
  overdueDeposits: '筆',
  depositDates: '筆',
}

export function warrantyLeftText(daysLeft: number): string {
  return daysLeft === 0 ? '保固今天到期' : `保固 ${daysLeft} 天後到期`
}

function joinCounts(parts: [number | undefined, string, string][]): string {
  return parts
    .filter(([count]) => count)
    .map(([count, label, unit]) => `${label} ${count} ${unit}`)
    .join('、')
}

function crewRequestReason({ openCrewRequests = 0, nextCrewRequest: next }: CaseSummary, today: string): string {
  if (!next) {
    return `${focusLabels.crewRequests} ${openCrewRequests} ${focusUnits.crewRequests}`
  }
  const item = requestSummary({ item: next.item, quantity: next.quantity ?? '' })
  const when = next.neededOn ? `，${neededText(next.neededOn, today)}` : ''
  return `師傅要的：${item}${when}${openCrewRequests > 1 ? `（共 ${openCrewRequests} 項）` : ''}`
}

function neededText(neededOn: string, today: string): string {
  const label = dueLabel(neededOn, today)
  return neededOn < today ? label : `${label}要`
}

export function focusReason(c: Case, focus: TodayFocus, today = todayInTaipei()): string {
  const { summary } = c
  switch (focus) {
    case 'drawingUpdates':
      return `${unseenCrewsLabel([summary])} ${unseenCrewCount(summary)} ${focusUnits.drawingUpdates}`
    case 'delayRisk':
      return delayRiskSummary(summary.delayRisks ?? [])
    case 'crewReadiness':
      return readinessDetail(homeReadiness(summary, today))
    case 'warrantyCheckin':
      return warrantyLeftText(c.warranty?.daysLeft ?? 0)
    case 'remind':
      return [`${focusLabels.remind} ${focusCounts.remind(summary, today)} 件`, laterDecisions(summary, today)].filter(Boolean).join('，')
    case 'clientLate':
      return clientDeadlines(summary, today).map(({ text }) => text).join('，')
    case 'overduePayments': {
      const count = overduePaymentCount(summary)
      return `${focusLabels.overduePayments} ${summary.paymentOverdueDays ?? 0} 天${count > 1 ? `（${count} 筆）` : ''}`
    }
    case 'crewRequests':
      return crewRequestReason(summary, today)
    case 'crewReschedules':
      return summary.crewReschedules?.length ? rescheduleText(rescheduleAsks(summary, today)) : ''
    case 'standInAnswers':
      return summary.standInAnswers?.length ? standInAnswersText(standInAnswersFirst(summary)) : ''
    case 'crewDatesUntold':
      return focusCounts.crewDatesUntold(summary, today) > 0 ? untoldText(untoldDates(summary, today)) : ''
    case 'changeTotal':
      return focusLabels.changeTotal
    case 'profitDrop':
      return summary.profitDrop ? profitDropText(summary.profitDrop) : ''
    case 'clientReplies':
      return joinCounts([
        [summary.openClientRequests, '業主提問或調整', '項'],
        [summary.appointmentRequests, '業主想改到場時間', '個'],
        [summary.listsAsked?.length, '業主請你修改', '份清單'],
        [summary.proposalsAsked?.length, '業主請你修改', '份設計提案'],
        [summary.needsToReview, '需求清單的補充', '項'],
        [summary.outletsToReview, '開關插座表的補充', '項'],
        [summary.cabinetsToReview, '櫃體表的補充', '項'],
        [summary.lightsToReview, '燈具表的補充', '項'],
        [summary.sizesToReview, '已用的家電尺寸有改', '項'],
      ])
    case 'materialOrders':
      return joinCounts([
        [summary.materialOrdersOverdue, '材料逾期未到', '項'],
        [summary.materialOrdersLate, '材料到貨晚於進場', '項'],
      ])
    case 'selectionsToPrice':
      return `${selectionPricesLabel([summary])} ${focusCounts.selectionsToPrice(summary)} ${focusUnits.selectionsToPrice}`
    case 'unsentShares':
      return unsentTitle(unsentInSummaries([summary]))
    case 'weeklyReport':
    case 'feedback':
      return focusLabels[focus]
    case 'designSteps':
      return designStepsText(summary.designStepsDue ?? [])
    case 'selectionsToOrder':
      return summary.selectionsToOrder?.length ? `${dueSelectionTitle(summary.selectionsToOrder)}，${dueSelectionTiming(summary.selectionsToOrder, today)}` : ''
    case 'unpaidLabor':
      return `${focusLabels.unpaidLabor} ${unpaidLaborCount(summary)} 位・${formatMoney(summary.unpaidLaborAmount ?? 0)}`
    default:
      return `${focusLabels[focus]} ${focusCounts[focus](summary)} ${focusUnits[focus]}`
  }
}

function lateText(dueOn: string | undefined, today: string): string {
  const late = dueOn ? daysBetween(dueOn, today) : 0
  return late > 0 ? `已過 ${late} 天` : '今天到期'
}

export function payablesTask(due: Payable[], today: string): TodayTask {
  if (due.length === 1) {
    const [only] = due
    return {
      key: 'payables',
      label: `該付 ${only.payee} ${formatMoney(only.amount)}（${lateText(only.dueOn, today)}）`,
      detail: [only.caseName, only.trade || only.note].filter(Boolean).join('・'),
      to: '/money#payables',
    }
  }
  return { key: 'payables', label: `該付款 ${due.length} 筆`, detail: `合計 ${formatMoney(due.reduce((sum, p) => sum + p.amount, 0))}`, to: '/money#payables' }
}

export const overpaymentsAnchor = 'overpayments'

export function overpaymentsTask(open: OpenOverpayment[]): TodayTask {
  const total = open.reduce((sum, o) => sum + o.amount, 0)
  const names = caseNames(open.map((o) => ({ name: o.caseName })))
  return {
    key: 'overpayments',
    label: `溢收待退 ${open.length} 案`,
    detail: `${names}・共 ${formatMoney(total)}`,
    to: open.length === 1 ? clientRefundsPath(open[0].caseId) : `/money#${overpaymentsAnchor}`,
  }
}

function stopNoticeTasks(notices: StopNotice[], today: string): TodayTask[] {
  return notices
    .filter((notice) => noticeStatus(notice, today).onLinks)
    .map((notice) => ({ notice, unsent: unsentCases(notice) }))
    .filter((entry) => entry.unsent.length > 0)
    .map(({ notice, unsent }) => ({
      key: `stopNotice-${notice.id}` as const,
      label: `${notice.title}：還有 ${unsent.length} 案沒通知`,
      detail: `${formatDayRange(notice.startsOn, notice.endsOn)}停工・${caseNames(unsent)}`,
      to: '/studio/stop-notices',
    }))
}

function resumeTasks(notices: StopNotice[]): TodayTask[] {
  return notices
    .map((notice) => ({ notice, waiting: unconfirmedResumeCrews(notice) }))
    .filter((entry) => entry.waiting.length > 0)
    .map(({ notice, waiting }) => ({
      key: `resume-${notice.id}` as const,
      label: `復工：${waiting.length} 位師傅還沒確認進場`,
      detail: `${notice.title}・${caseNames([...new Set(waiting.map(({ entry }) => entry))])}`,
      to: '/studio/stop-notices',
    }))
}

function designStepsTask(entries: CaseCount[]): TodayTask {
  const count = total(entries)
  if (count > 1) {
    return caseTask('designSteps', entries, `${focusLabels.designSteps} ${count} 步`)
  }
  const [{ c }] = entries
  const [step] = c.summary.designStepsDue ?? []
  return { key: 'designSteps', label: `${focusLabels.designSteps}：${step.name}`, detail: `${formatDay(step.dueOn)}・${c.name}`, to: singleCasePaths.designSteps(c) }
}

function selectionsToOrderTask(entries: CaseCount[], today: string): TodayTask {
  if (entries.length > 1) {
    return caseTask('selectionsToOrder', entries, `${focusLabels.selectionsToOrder} ${total(entries)} 項`)
  }
  const [{ c }] = entries
  const due = c.summary.selectionsToOrder ?? []
  return { key: 'selectionsToOrder', label: dueSelectionTitle(due), detail: `${c.name}・${dueSelectionTiming(due, today)}`, to: singleCasePaths.selectionsToOrder(c) }
}

function quietLeads(leads: StaleLead[], cases: Case[]): StaleLead[] {
  const listedElsewhere = new Set(cases.filter((c) => (c.summary.clientRemindsDue ?? 0) > 0 || transferReportCount(c.summary) > 0 || clientReplyCount(c.summary) > 0 || designStepsDueCount(c.summary) > 0).map((c) => c.id))
  return leads.filter((lead) => lead.kind === 'intake' || !listedElsewhere.has(lead.id))
}

export function dueTodosTask(todos: Todo[], today: string): TodayTask {
  if (todos.length === 1) {
    const [only] = todos
    return { key: 'todos', label: `待辦：${only.title}（${dueLabel(only.dueOn, today)}）`, detail: only.caseName, to: `/cases/${only.caseId}#${caseTodosAnchor}` }
  }
  return { key: 'todos', label: `到期的待辦 ${todos.length} 項`, detail: caseNames(todos.map((todo) => ({ name: todo.title })), '項') }
}

export function samplesTask(due: BorrowedDue[], today: string): TodayTask {
  if (due.length === 1) {
    const [{ vendor, count, returnOn }] = due
    const when = dueLabel(returnOn, today)
    return { key: 'samplesDue', label: `該還 ${vendor} 的樣品 ${count} 件`, detail: returnOn < today ? when : `${when}要還`, to: borrowedPath }
  }
  return { key: 'samplesDue', label: `該還樣品 ${due.length} 家`, detail: caseNames(due.map(({ vendor }) => ({ name: vendor })), '家'), to: borrowedPath }
}

export function permitDue(c: Case): string {
  const stage = caseStage(c)
  const notice = permitNotice(c.permitStage, stage === 'building', stage === 'done')
  if (!c.needsPermit || !notice.warning) {
    return ''
  }
  return c.permitStage === 'approved' ? '待申請竣工查驗' : '尚未取得裝修許可'
}

function lateFinishTasks(cases: Case[], today: string): TodayTask[] {
  const late = cases.map((c) => ({ c, days: c.summary.delayRisks?.length ? 0 : finishOverdueDays(c, today) })).filter(({ days }) => days > 0)
  if (late.length === 0) {
    return []
  }
  const detail = caseNames(late.map(({ c }) => c))
  const [{ c, days }] = late
  return [late.length === 1 ? { key: 'lateFinish', label: `超過預計完工 ${days} 天`, detail, to: `/cases/${c.id}?tab=schedule` } : { key: 'lateFinish', label: `超過預計完工 ${late.length} 案`, detail }]
}

function permitTasks(cases: Case[]): TodayTask[] {
  const waiting = cases.filter((c) => permitDue(c))
  if (waiting.length === 0) {
    return []
  }
  const [only] = waiting
  return [waiting.length === 1 ? { key: 'permit', label: permitDue(only), detail: only.name, to: `/cases/${only.id}/edit` } : { key: 'permit', label: `裝修許可要辦 ${waiting.length} 案`, detail: caseNames(waiting) }]
}

function reasonTask(key: 'crewReschedules' | 'standInAnswers' | 'crewDatesUntold' | 'overduePayments' | 'clientLate' | 'crewRequests' | 'changeTotal' | 'profitDrop', cases: Case[], unit: string, today: string): TodayTask[] {
  const entries = countsBy(cases, (summary) => focusCounts[key](summary, today))
  if (entries.length === 0) {
    return []
  }
  return [caseTask(key, entries, entries.length === 1 ? focusReason(entries[0].c, key, today) : `${focusLabels[key]} ${total(entries)} ${unit}`)]
}

export function todayTasks(
  cases: Case[],
  due: Payable[],
  today = todayInTaipei(),
  notices: StopNotice[] = [],
  overpayments: OpenOverpayment[] = [],
  staleLeads: StaleLead[] = [],
  todos: Todo[] = [],
  weekCrews: string[] = [],
  samples: BorrowedDue[] = [],
): TodayTask[] {
  const tasks: TodayTask[] = []
  const billing = countsBy(cases, (s) => (s.billingReady ?? 0) + (s.retentionDue ?? 0))
  if (billing.length > 0) {
    const only = billing.length === 1 ? billing[0].c : null
    tasks.push({
      key: 'billing',
      label: `可以請款 ${total(billing)} 期`,
      detail: caseNames(billing.map((entry) => entry.c)),
      to: only ? billingDuePath(only.id) : '/money#billable',
    })
  }
  if (due.length > 0) {
    tasks.push(payablesTask(due, today))
  }
  if (overpayments.length > 0) {
    tasks.push(overpaymentsTask(overpayments))
  }
  if (todos.length > 0) {
    tasks.push(dueTodosTask(todos, today))
  }
  if (samples.length > 0) {
    tasks.push(samplesTask(samples, today))
  }
  tasks.push(...reasonTask('crewReschedules', cases, '組', today))
  tasks.push(...reasonTask('standInAnswers', cases, '位', today))
  tasks.push(...reasonTask('crewDatesUntold', cases, '組', today))
  tasks.push(...reasonTask('overduePayments', cases, '筆', today))
  tasks.push(...reasonTask('clientLate', cases, '件', today))
  tasks.push(...reasonTask('crewRequests', cases, '項', today))
  tasks.push(...reasonTask('changeTotal', cases, '案', today))
  tasks.push(...reasonTask('profitDrop', cases, '案', today))
  tasks.push(...lateFinishTasks(cases, today))
  tasks.push(...permitTasks(cases))
  tasks.push(...stopNoticeTasks(notices, today))
  tasks.push(...resumeTasks(notices))
  for (const key of countedTasks) {
    const counted = countsBy(cases, focusCounts[key])
    if (counted.length > 0) {
      const label = key === 'selectionsToPrice' ? selectionPricesLabel(counted.map(({ c }) => c.summary)) : focusLabels[key]
      tasks.push(caseTask(key, counted, `${label} ${total(counted)} ${focusUnits[key]}`))
    }
  }
  const unsent = countsBy(cases, focusCounts.unsentShares)
  if (unsent.length > 0) {
    const summaries = unsent.map(({ c }) => c.summary)
    const detail = unsentDetail(summaries)
    tasks.push(caseTask('unsentShares', unsent, unsentTitle(unsentInSummaries(summaries)), detail && `・${detail}`))
  }
  const unseen = countsBy(cases, unseenCrewCount)
  if (unseen.length > 0) {
    const task = caseTask('drawingUpdates', unseen, `${unseenCrewsLabel(unseen.map((entry) => entry.c.summary))} ${total(unseen)} ${focusUnits.drawingUpdates}`)
    const [{ c }] = unseen
    tasks.push(unseen.length === 1 ? { ...task, detail: `${c.name}・${unseenChangesText(c.summary)}` } : task)
  }
  const delayed = countsBy(cases, delayRiskCount)
  if (delayed.length === 1) {
    const [{ c }] = delayed
    tasks.push({ key: 'delayRisk', label: `${c.name}・${focusLabels.delayRisk}`, detail: delayRiskSummary(c.summary.delayRisks ?? []), to: singleCasePaths.delayRisk(c) })
  } else if (delayed.length > 1) {
    tasks.push(caseTask('delayRisk', delayed, `${focusLabels.delayRisk} ${delayed.length} 案`))
  }
  const warrantyCheckin = countsBy(cases, warrantyCheckinDueCount)
  if (warrantyCheckin.length === 1) {
    const [{ c }] = warrantyCheckin
    const daysLeft = c.warranty?.daysLeft ?? 0
    tasks.push({
      key: 'warrantyCheckin',
      label: `${warrantyLeftText(daysLeft)}：${c.name}`,
      detail: '傳 LINE 邀業主檢查並報修',
      to: singleCasePaths.warrantyCheckin(c),
    })
  } else if (warrantyCheckin.length > 1) {
    tasks.push(caseTask('warrantyCheckin', warrantyCheckin, `${focusLabels.warrantyCheckin} ${warrantyCheckin.length} 案`))
  }
  const resuming = new Set(notices.flatMap(unconfirmedResumeCrews).map(({ crew }) => crew.assignmentId))
  const unready = cases.map((c) => ({ c, crews: homeReadiness(c.summary, today, resuming) })).filter(({ crews }) => crews.length > 0)
  if (unready.length === 1) {
    const [{ c, crews }] = unready
    tasks.push({ key: 'crewReadiness', label: `${c.name}・${focusLabels.crewReadiness}`, detail: readinessDetail(crews), to: readinessPath(c.id, crews) })
  } else if (unready.length > 1) {
    tasks.push({ key: 'crewReadiness', label: `${focusLabels.crewReadiness} ${unready.length} 案`, detail: readinessCaseList(unready) })
  }
  const toOrder = countsBy(cases, selectionsToOrderCount)
  if (toOrder.length > 0) {
    tasks.push(selectionsToOrderTask(toOrder, today))
  }
  const remind = countsBy(cases, (summary) => focusCounts.remind(summary, today))
  if (remind.length > 0) {
    const decisions = remind.length === 1 ? laterDecisions(remind[0].c.summary, today) : ''
    tasks.push(caseTask('remind', remind, `${focusLabels.remind} ${remind.length} 案`, decisions && `・${decisions}`))
  }
  const drawings = countsBy(cases, drawingRemindCount)
  if (drawings.length > 0) {
    tasks.push(caseTask('drawings', drawings, `${focusLabels.drawings} ${total(drawings)} 份`, drawingsWaitingText(drawings)))
  }
  const designSteps = countsBy(cases, designStepsDueCount)
  if (designSteps.length > 0) {
    tasks.push(designStepsTask(designSteps))
  }
  const quiet = quietLeads(staleLeads, cases)
  if (quiet.length > 0) {
    tasks.push({
      key: 'leads',
      label: `${quiet.length} 位洽談中的客人超過 7 天沒動`,
      detail: caseNames(quiet.map((lead) => ({ name: leadTitle(lead) })), '位'),
      to: leadsPath,
    })
  }
  if (weekCrews.length > 0) {
    tasks.push({ key: 'crewWeek', label: `下週行程還有 ${weekCrews.length} 位師傅沒傳`, detail: caseNames(weekCrews.map((name) => ({ name })), '位'), to: crewWeekPath })
  }
  const clientItems = countsBy(cases, clientItemsDueCount)
  if (clientItems.length > 0) {
    tasks.push(caseTask('clientItems', clientItems, `${focusLabels.clientItems} ${total(clientItems)} 項`))
  }
  const materials = countsBy(cases, materialChaseCount)
  if (materials.length > 0) {
    const task = caseTask('materialOrders', materials, `${focusLabels.materialOrders} ${total(materials)} 項`)
    const oneCase = countsBy(cases, materialOrderAlertCount).length === 1
    tasks.push({ key: task.key, label: task.label, detail: task.detail, to: oneCase ? task.to : materialOrdersPagePath })
  }
  const claims = countsBy(cases, crewClaimCount)
  if (claims.length > 0) {
    tasks.push(caseTask('crewClaims', claims, `${focusLabels.crewClaims} ${total(claims)} 筆`))
  }
  const crewDone = countsBy(cases, crewDoneToConfirmCount)
  if (crewDone.length > 0) {
    tasks.push(caseTask('crewDone', crewDone, `${focusLabels.crewDone} ${total(crewDone)} 項`))
  }
  const insurance = countsBy(cases, crewInsuranceDueCount)
  if (insurance.length > 0) {
    const crewCount = new Set(insurance.flatMap((entry) => entry.c.summary.crewInsuranceContactIds ?? [])).size
    tasks.push(caseTask('crewInsurance', insurance, `${focusLabels.crewInsurance} ${crewCount || total(insurance)} 位`))
  }
  const labor = countsBy(cases, unpaidLaborCount)
  if (labor.length > 0) {
    const amount = labor.reduce((sum, entry) => sum + (entry.c.summary.unpaidLaborAmount ?? 0), 0)
    tasks.push(caseTask('unpaidLabor', labor, `${focusLabels.unpaidLabor} ${total(labor)} 位`, `・共 ${formatMoney(amount)}`))
  }
  const replies = countsBy(cases, clientReplyCount)
  if (replies.length > 0) {
    tasks.push(caseTask('clientReplies', replies, `${focusLabels.clientReplies} ${total(replies)} 件`))
  }
  for (const key of ['weeklyReport', 'feedback'] as const) {
    const due = countsBy(cases, focusCounts[key])
    if (due.length > 0) {
      tasks.push(caseTask(key, due, `${focusLabels[key]} ${due.length} 案`))
    }
  }
  const invoiceReady = countsBy(cases, (s) => s.invoiceReady ?? 0)
  if (invoiceReady.length > 0) {
    tasks.push({
      key: 'invoiceReady',
      label: `可以開發票了：${total(invoiceReady)} 筆收款已有業主發票資訊`,
      detail: caseNames(invoiceReady.map((entry) => entry.c)),
      to: '/money#uninvoiced',
    })
  }
  return tasks.sort((a, b) => taskRank(a) - taskRank(b))
}
