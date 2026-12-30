import { selectionPricesLabel, selectionPricesPath } from './selectionPrices.ts'
import type { Case, CaseSummary } from '../api/types.ts'
import { designStepsText, expiryLabel, waitingClientAnchor } from './attention.ts'
import { formatMoney, todayInTaipei } from './format.ts'
import { unsentInSummaries, unsentTitle } from './unsentShares.ts'
import { dueLabel } from './todos.ts'
import { quotePath } from './quoteLinks.ts'
import { delayRiskAnchor, delayRiskCount, delayRiskSummary } from './delayRisk.ts'
import { rescheduleAsks, rescheduleText, untoldDates, untoldText } from './crewDatesPending.ts'
import { crewFixesText } from './crewFixes.ts'
import { standInAnswersFirst, standInAnswersText } from './standInAnswers.ts'
import { standInPath } from './standInPath.ts'
import { crewRequestsAnchor, requestSummary } from './crewRequests.ts'
import { homeReadiness, readinessCovers, readinessDetail, readinessPath } from './crewReadiness.ts'
import { dueDecisionText, dueSelectionTitle, dueSelectionTiming } from './selectionDecisions.ts'
import { unseenChangesPath, unseenCrewCount, unseenCrewsLabel } from './drawingUpdates.ts'
import { addDays } from './dateText.ts'
import type { ListKind } from './casePlaces.ts'
import { siteKeysAnchor, listPath, crewPricesAnchor, caseMarginPath, scheduleAnchor, schedulePath, crewPayPath, itemSizesPath, materialOrdersAnchor, crewClaimsAnchor, transferReportPath, crewIssuesPath, selectionOrdersPath, clientItemsAnchor, warrantyCheckinAnchor, caseFeedbackAnchor } from './casePlaces.ts'
import { profitDropText } from './profitDrop.ts'
import { neighborNoticePath } from './neighborNoticePath.ts'
import { keysOutText } from './keyPlace.ts'
import { waitingCrewIssues, otherOpenCrewIssues, materialOrderAlertCount } from './summaryCounts.ts'
import { openRequestTab } from './clientRequestNames.ts'
import { caseVisitsPath } from './agendaPath.ts'

export type TodayFocus = 'crewIssuesWaiting' | 'crewChangeDrafts' | 'crewResults' | 'crewReschedules' | 'standInAnswers' | 'crewDatesUntold' | 'crewFixes' | 'unsentShares' | 'selectionsToRedo' | 'selectionsToPrice' | 'changeDrafts' | 'changeShifts' | 'quoteCredit' | 'crewIssues' | 'drawingUpdates' | 'delayRisk' | 'crewReadiness' | 'warrantyCheckin' | 'remind' | 'drawings' | 'crewClaims' | 'crewPrices' | 'workOrders' | 'addedWork' | 'unpaidLabor' | 'clientReplies' | 'clientItems' | 'materialOrders' | 'feedback' | 'weeklyReport' | 'crewInsurance' | 'crewDone' | 'crewPayUnset' | 'designSteps' | 'selectionsToOrder' | 'overduePayments' | 'transferReports' | 'clientLate' | 'crewRequests' | 'crewReports' | 'repairs' | 'defectReports' | 'punch' | 'overdueDeposits' | 'depositDates' | 'changeTotal' | 'profitDrop' | 'keysToCollect' | 'noticeOutdated'

export function clientReplyCount(summary: CaseSummary): number {
  return (summary.listsAsked?.length ?? 0) + (summary.proposalsAsked?.length ?? 0) + (summary.openClientRequests ?? 0) + (summary.appointmentRequests ?? 0) + (summary.needsToReview ?? 0) + (summary.outletsToReview ?? 0) + (summary.cabinetsToReview ?? 0) + (summary.lightsToReview ?? 0) + (summary.doorsToReview ?? 0) + (summary.airconsToReview ?? 0) + (summary.sizesToReview ?? 0)
}

export function crewClaimCount(summary: CaseSummary): number {
  return summary.pendingCrewClaims ?? 0
}

export function clientItemsDueCount(summary: CaseSummary): number {
  return summary.clientItemsDue ?? 0
}

export function remindCount(summary: CaseSummary, today = todayInTaipei()): number {
  const selections = readinessCovers(summary, 'selections', today) ? (summary.selectionRemindsDue ?? 0) : 0
  const outlets = readinessCovers(summary, 'outlets', today) ? (summary.outletRemindsDue ?? 0) : 0
  const cabinets = readinessCovers(summary, 'cabinets', today) ? (summary.cabinetRemindsDue ?? 0) : 0
  const lights = readinessCovers(summary, 'lights', today) ? (summary.lightRemindsDue ?? 0) : 0
  const doors = readinessCovers(summary, 'doors', today) ? (summary.doorRemindsDue ?? 0) : 0
  const aircons = readinessCovers(summary, 'aircons', today) ? (summary.airconRemindsDue ?? 0) : 0
  return Math.max(0, (summary.clientRemindsDue ?? 0) - (summary.drawingRemindsDue ?? 0) - selections - outlets - cabinets - lights - doors - aircons)
}

export function transferReportCount(summary: CaseSummary): number {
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
  return Math.min(remindCount(summary, today), clientDeadlines(summary, today).reduce((sum, { count }) => sum + count, 0))
}

export function laterDecisions(summary: CaseSummary, today: string): string {
  return clientDeadlines(summary, today).some(({ text }) => text === decisionsToRemind(summary, today)) ? '' : decisionsToRemind(summary, today)
}

function decisionsToRemind(summary: CaseSummary, today: string): string {
  return summary.selectionRemindsDue && !readinessCovers(summary, 'selections', today) ? dueDecisionText(summary.selectionDecisions, today) : ''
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
    return caseVisitsPath(id)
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
    ['doors', summary.doorsToReview],
    ['aircons', summary.airconsToReview],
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

export const singleCasePaths: Record<TodayFocus, (c: Case) => string> = {
  crewIssuesWaiting: (c) => crewIssuesPath(c.id),
  crewIssues: (c) => crewIssuesPath(c.id),
  drawingUpdates: (c) => unseenChangesPath(c.id, c.summary),
  crewChangeDrafts: (c) => changeOrderPath(c.summary.crewChangeDrafts, crewIssuesPath(c.id)),
  crewResults: (c) => changeOrderPath(c.summary.crewResultsToTell, crewIssuesPath(c.id)),
  crewReschedules: (c) => schedulePath(c.id, rescheduleAsks(c.summary, todayInTaipei())[0]?.assignmentId ?? 0),
  standInAnswers: standInAnswersPath,
  crewDatesUntold: (c) => schedulePath(c.id, untoldDates(c.summary, todayInTaipei())[0]?.assignmentId ?? 0),
  crewFixes: (c) => crewIssuesPath(c.id),
  unsentShares: (c) => `/cases/${c.id}#${waitingClientAnchor}`,
  selectionsToRedo: (c) => `/cases/${c.id}?tab=selections`,
  selectionsToPrice: selectionPricesPath,
  changeDrafts: (c) => changeOrderPath(c.summary.changeDrafts, `/cases/${c.id}?tab=changes`),
  changeShifts: (c) => changeOrderPath(c.summary.changeOrdersToShift, `/cases/${c.id}?tab=changes`),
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
  crewPayUnset: (c) => crewPayPath(c.id, c.summary.crewPayUnset?.[0] ?? 0),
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
  keysToCollect: (c) => `/cases/${c.id}?tab=schedule#${siteKeysAnchor}`,
  profitDrop: (c) => caseMarginPath(c.id, false),
  noticeOutdated: (c) => neighborNoticePath(c.id),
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
  crewFixes: (summary) => summary.crewFixes?.length ?? 0,
  unsentShares: (summary) => summary.unsentShares ?? 0,
  selectionsToRedo: (summary) => summary.selectionsToRedo ?? 0,
  selectionsToPrice: (summary) => summary.selectionsToPrice ?? 0,
  changeDrafts: (summary) => summary.changeDrafts?.length ?? 0,
  changeShifts: (summary) => summary.changeOrdersToShift?.length ?? 0,
  quoteCredit: (summary) => summary.outdatedCreditQuotes?.length ?? 0,
  delayRisk: delayRiskCount,
  crewReadiness: (summary, today) => homeReadiness(summary, today).length,
  warrantyCheckin: warrantyCheckinDueCount,
  remind: (summary, today) => remindCount(summary, today) - clientLateCount(summary, today),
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
  crewPayUnset: (summary) => summary.crewPayUnset?.length ?? 0,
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
  keysToCollect: (summary) => summary.keysToCollect?.length ?? 0,
  profitDrop: (summary) => (summary.profitDrop ? 1 : 0),
  noticeOutdated: (summary) => (summary.noticeOutdated ? 1 : 0),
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
  crewFixes: '等師傅回來改',
  unsentShares: '連結或修改還沒傳給業主',
  selectionsToRedo: '業主都不喜歡，要補新選項',
  selectionsToPrice: '業主選的有價差，還沒處理',
  changeDrafts: '變更單草稿還沒傳給業主',
  changeShifts: '業主同意加工期，排程還沒順延',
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
  crewPayUnset: '師傅做完了，等你填工錢',
  designSteps: '設計步驟到期',
  selectionsToOrder: '選材該下訂',
  overduePayments: '請款逾期',
  transferReports: '業主已回報匯款，等你確認',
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
  keysToCollect: '師傅做完了，鑰匙還沒收回',
  noticeOutdated: '日期改了，給鄰居的公告是舊的',
}

export const focusUnits: Record<Exclude<TodayFocus, 'delayRisk' | 'crewReadiness' | 'warrantyCheckin' | 'remind' | 'clientReplies' | 'materialOrders' | 'feedback' | 'weeklyReport' | 'designSteps' | 'selectionsToOrder' | 'clientLate' | 'changeTotal' | 'profitDrop' | 'keysToCollect'>, string> = {
  crewIssuesWaiting: '件',
  crewIssues: '件',
  drawingUpdates: '組',
  crewChangeDrafts: '張',
  crewResults: '件',
  crewReschedules: '組',
  standInAnswers: '位',
  crewDatesUntold: '組',
  crewFixes: '件',
  unsentShares: '份',
  selectionsToRedo: '項',
  selectionsToPrice: '項',
  changeDrafts: '張',
  changeShifts: '張',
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
  crewPayUnset: '位',
  overduePayments: '筆',
  transferReports: '筆',
  crewRequests: '項',
  crewReports: '組',
  defectReports: '處',
  repairs: '項',
  punch: '項',
  overdueDeposits: '筆',
  depositDates: '筆',
  noticeOutdated: '份',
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
    case 'crewFixes':
      return summary.crewFixes?.length ? crewFixesText(summary.crewFixes, today) : ''
    case 'changeTotal':
    case 'noticeOutdated':
      return focusLabels[focus]
    case 'profitDrop':
      return summary.profitDrop ? profitDropText(summary.profitDrop) : ''
    case 'keysToCollect':
      return keysOutText(summary.keysToCollect ?? [])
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
        [summary.doorsToReview, '室內門表的補充', '項'],
        [summary.airconsToReview, '冷氣配置表的補充', '項'],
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
