import type { Case, CaseSummary } from '../api/types.ts'
import { clientTodosWaiting, waitingClientAnchor } from './attention.ts'
import { alertTiming, type CaseAlert } from './caseAlerts.ts'
import type { CaseTabTarget } from './caseTabs.ts'
import { dueDay, siteDay } from './caseUrgency.ts'
import { casePageReadiness, readinessDetail, readinessPath } from './crewReadiness.ts'
import { crewRequestsAnchor } from './crewRequests.ts'
import { delayRiskSummary } from './delayRisk.ts'
import { unseenByCrews, unseenChangesPath, unseenChangesText, unseenCrewCount, unseenCrewsLabel } from './drawingUpdates.ts'
import { todayInTaipei } from './format.ts'
import { permitWarning } from './permitWarning.ts'
import { daysPastFinish } from './plannedDates.ts'
import { caseTodosAnchor } from './todos.ts'
import { unsentInSummaries, unsentParts, unsentTitle } from './unsentShares.ts'
import { waitedDays, waitedText } from './waitingSince.ts'
import { formatDay, addDays } from './dateText.ts'
import { questionPath } from './clientRequestNames.ts'
import { listPath, itemSizesPath, needsPath, crewClaimsAnchor, billingDuePath, transferReportPath, clientRefundsPath, warrantyCheckinAnchor, caseFormPath } from './casePlaces.ts'
import { listNames } from './clientListNames.ts'
import { dueSelectionTitle, entryText } from './selectionDecisions.ts'
import { overpaymentLabel } from './refundText.ts'
import type { TaskGroup } from './taskOrder.ts'
import type { TodayFocus } from './caseFocus.ts'
import { remindCount, drawingRemindCount, focusPath, focusCounts, focusLabels, focusReason } from './caseFocus.ts'
import { visitsTab } from './caseTabs.ts'

type AlertSource = (caseData: Case, today: string) => CaseAlert[]

type NotOnCasePage = { notOnCasePage: string }

function onlyWhen(shown: unknown, alert: () => CaseAlert): CaseAlert[] {
  return shown ? [alert()] : []
}

function crewSoon(startsOn: string, today: string): boolean {
  return startsOn <= addDays(today, 1)
}

function pathTarget(caseId: number, path: string): CaseAlert['opens'] {
  const [, tab] = path.match(new RegExp(`^/cases/${caseId}\\?tab=([a-z-]+)$`)) ?? []
  return tab ? ({ tab } as CaseAlert['opens']) : { to: path }
}

export function weeklySentText({ weeklyReport }: CaseSummary): string {
  return weeklyReport?.lastSentOn ? `上次 ${formatDay(weeklyReport.lastSentOn)}傳，業主${weeklyReport.opened ? '看過了' : '還沒打開'}` : ''
}

function countedAlert(focus: TodayFocus, extra: Partial<CaseAlert> = {}): AlertSource {
  return (caseData, today) =>
    onlyWhen(focusCounts[focus](caseData.summary, today) > 0, () => ({
      key: focus,
      title: focusReason(caseData, focus, today),
      opens: pathTarget(caseData.id, focusPath(caseData, focus)),
      like: focus,
      ...extra,
    }))
}

function billingReadyAlert({ id, summary }: Case): CaseAlert[] {
  const retention = summary.retentionDue ?? 0
  const count = (summary.billingReady ?? 0) + retention
  return onlyWhen(count, () => ({
    key: 'billingReady',
    title: count === retention ? `保留款可以請款了 ${count} 筆` : `可以請款 ${count} 期`,
    note: count > retention && retention > 0 ? `含保留款 ${retention} 筆` : undefined,
    opens: { to: billingDuePath(id) },
    like: 'billing',
  }))
}

function overduePaymentsAlert({ summary }: Case): CaseAlert[] {
  return onlyWhen(summary.overduePaymentsCount, () => ({
    key: 'overduePayments',
    title: `請款逾期未付 ${summary.overduePaymentsCount} 筆`,
    opens: { tab: 'payments' },
    like: 'overduePayments',
    overdue: true,
    timing: '已逾期',
  }))
}

function payablesAlert({ summary }: Case): CaseAlert[] {
  return onlyWhen(summary.payablesDue, () => ({
    key: 'payables',
    title: `該付款 ${summary.payablesDue} 筆`,
    amount: summary.payablesDueAmount,
    opens: { tab: 'expenses' },
    like: 'payables',
    dueOn: summary.payablesDueOn,
  }))
}

function overpaymentAlert({ id, summary }: Case): CaseAlert[] {
  return onlyWhen(summary.overpaymentDue, () => ({
    key: 'overpayment',
    title: overpaymentLabel(summary.overpaymentDue ?? 0),
    opens: { to: clientRefundsPath(id) },
    like: 'overpayments',
    timing: '記錄退款',
  }))
}

function clientRequestAlerts({ id, summary }: Pick<Case, 'id' | 'summary'>): CaseAlert[] {
  const onQuote = summary.openQuoteQuestions ?? 0
  const onAgreement = summary.openAgreementQuestions ?? 0
  const onContract = summary.openContractQuestions ?? 0
  const onSelections = summary.openSelectionQuestions ?? 0
  const onDrawings = summary.openDrawingQuestions ?? 0
  const onMeetings = summary.openMeetingQuestions ?? 0
  const onSettlement = summary.openSettlementQuestions ?? 0
  const asked: [string, number, CaseTabTarget, string?][] = [
    ['業主對報價單的提問', onQuote, 'quotes'],
    ['業主對設計委託單的提問', onAgreement, 'design-agreement'],
    ['業主對工程合約書的提問', onContract, 'quotes', 'contract'],
    ['業主對圖面的提問', onDrawings, 'documents'],
    ['業主對會議紀錄的提問', onMeetings, 'meetings'],
    ['業主對選材的提問', onSelections, 'selections'],
    ['業主提問或調整', Math.max(0, (summary.openClientRequests ?? 0) - onQuote - onAgreement - onContract - onSelections - onDrawings - onMeetings - onSettlement), 'changes'],
  ]
  const settlement = onlyWhen(onSettlement, () => ({ key: 'clientRequests-settlement', title: `業主對結算單的提問 ${onSettlement} 項`, opens: { to: questionPath(id, 'settlement') }, like: 'clientReplies', timing: '等你回覆' }))
  const others = asked
    .filter(([, count]) => count > 0)
    .map(([label, count, tab, key = tab]) => ({ key: `clientRequests-${key}`, title: `${label} ${count} 項`, opens: { tab }, like: 'clientReplies' as const, timing: '等你回覆' }))
  return [...settlement, ...others]
}

function transferReportsAlert({ id, summary }: Case): CaseAlert[] {
  const transfers = summary.pendingTransferReports ?? 0
  return onlyWhen(transfers, () => ({
    key: 'transfers',
    title: `業主已回報匯款，等你確認${transfers > 1 ? `（${transfers} 筆）` : ''}`,
    opens: pathTarget(id, transferReportPath({ id, summary })),
    like: 'transferReports',
  }))
}

function clientReplyAlerts({ id, summary }: Case): CaseAlert[] {
  return [
    ...clientRequestAlerts({ id, summary }),
    ...onlyWhen(summary.appointmentRequests, () => ({
      key: 'appointmentRequests',
      title: `業主想改到場時間 ${summary.appointmentRequests} 個`,
      opens: { tab: visitsTab },
      like: 'clientReplies',
      timing: '等你回覆',
    })),
    ...(summary.listsAsked ?? []).map((list): CaseAlert => ({
      key: `listAsked-${list}`,
      title: `業主請你修改${listNames[list]}`,
      opens: { to: listPath(list, id) },
      like: 'clientReplies',
      timing: '等你修改',
    })),
    ...(summary.proposalsAsked ?? []).map((proposalId): CaseAlert => ({
      key: `proposalAsked-${proposalId}`,
      title: '業主請你修改設計提案',
      opens: { to: `/proposals/${proposalId}` },
      like: 'clientReplies',
      timing: '等你改新版',
    })),
    ...onlyWhen(summary.needsToReview, () => ({
      key: 'needsToReview',
      title: `業主補充了需求清單 ${summary.needsToReview} 項`,
      opens: { to: needsPath(id) },
      like: 'clientReplies',
      timing: '等你看過',
    })),
    ...onlyWhen(summary.outletsToReview, () => ({
      key: 'outletsToReview',
      title: `業主補充了開關插座表 ${summary.outletsToReview} 項`,
      opens: { to: listPath('outlets', id) },
      like: 'clientReplies',
      timing: '等你看過',
    })),
    ...onlyWhen(summary.cabinetsToReview, () => ({
      key: 'cabinetsToReview',
      title: `業主補充了櫃體表 ${summary.cabinetsToReview} 項`,
      opens: { to: listPath('cabinets', id) },
      like: 'clientReplies',
      timing: '等你看過',
    })),
    ...onlyWhen(summary.lightsToReview, () => ({
      key: 'lightsToReview',
      title: `業主補充了燈具表 ${summary.lightsToReview} 項`,
      opens: { to: listPath('lights', id) },
      like: 'clientReplies',
      timing: '等你看過',
    })),
    ...onlyWhen(summary.doorsToReview, () => ({
      key: 'doorsToReview',
      title: `業主補充了室內門表 ${summary.doorsToReview} 項`,
      opens: { to: listPath('doors', id) },
      like: 'clientReplies',
      timing: '等你看過',
    })),
    ...onlyWhen(summary.airconsToReview, () => ({
      key: 'airconsToReview',
      title: `業主補充了冷氣配置表 ${summary.airconsToReview} 項`,
      opens: { to: listPath('aircons', id) },
      like: 'clientReplies',
      timing: '等你看過',
    })),
    ...onlyWhen(summary.sizesToReview, () => ({
      key: 'sizesToReview',
      title: `業主改了已用在圖上的家電尺寸 ${summary.sizesToReview} 項`,
      opens: { to: itemSizesPath(id) },
      like: 'clientReplies',
      timing: '等你看過',
    })),
  ]
}

function drawingUpdateAlert({ id, summary }: Case, today: string): CaseAlert[] {
  const unseen = unseenByCrews(summary)
  if (unseen.length === 0) {
    return []
  }
  const soonest = unseen.map((crew) => crew.startsOn).sort()[0]
  const working = soonest <= today
  return [
    {
      key: 'drawingUpdates',
      title: `${unseenCrewsLabel([summary])} ${unseenCrewCount(summary)} 組`,
      note: unseenChangesText(summary),
      opens: { to: unseenChangesPath(id, summary) },
      like: 'drawingUpdates',
      dueOn: working ? today : soonest,
      timing: working ? '施工中' : `${formatDay(soonest)}進場`,
    },
  ]
}

function enteringText(startsOn: string, today: string): string | undefined {
  if (startsOn <= today) {
    return '今天進場'
  }
  return crewSoon(startsOn, today) ? '明天進場' : undefined
}

function readinessAlert({ id, summary }: Case, today: string): CaseAlert[] {
  const crews = casePageReadiness(summary, today)
  return onlyWhen(crews.length, () => ({
    key: 'crewReadiness',
    title: focusLabels.crewReadiness,
    note: readinessDetail(crews),
    opens: { to: readinessPath(id, crews) },
    like: 'crewReadiness',
    dueOn: crews[0].startsOn,
    timing: enteringText(crews[0].startsOn, today),
  }))
}

function crewDayAlert(focus: 'crewReschedules' | 'standInAnswers' | 'crewDatesUntold'): AlertSource {
  return (caseData, today) =>
    countedAlert(focus, { dueOn: dueDay(focus, caseData, today) })(caseData, today).map((alert) => ({ ...alert, timing: alertTiming(alert, today) }))
}

function delayRiskAlert(caseData: Case, today: string): CaseAlert[] {
  const risks = caseData.summary.delayRisks ?? []
  return onlyWhen(risks.length, () => ({
    key: 'delayRisk',
    title: focusLabels.delayRisk,
    note: delayRiskSummary(risks),
    opens: { to: focusPath(caseData, 'delayRisk') },
    like: 'delayRisk',
    dueOn: dueDay('delayRisk', caseData, today),
  }))
}

function selectionOrderAlert(caseData: Case): CaseAlert[] {
  const due = caseData.summary.selectionsToOrder ?? []
  if (due.length === 0) {
    return []
  }
  const [first] = due
  const { orderBy, crewStartsOn } = first
  return [
    {
      key: 'selectionsToOrder',
      title: dueSelectionTitle(due),
      note: orderBy ? '最晚下訂日' : '還沒填交期',
      opens: { to: focusPath(caseData, 'selectionsToOrder') },
      like: 'selectionsToOrder',
      dueOn: orderBy || crewStartsOn,
      timing: orderBy ? undefined : entryText(first, crewStartsOn),
    },
  ]
}

function materialOrdersAlert(caseData: Case, today: string): CaseAlert[] {
  const late = (caseData.summary.materialOrdersOverdue ?? 0) > 0
  return countedAlert('materialOrders', late ? { overdue: true, timing: '' } : {})(caseData, today)
}

function unpaidLaborAlert(caseData: Case): CaseAlert[] {
  const { summary } = caseData
  return onlyWhen(summary.unpaidLabor, () => ({
    key: 'unpaidLabor',
    title: `${focusLabels.unpaidLabor} ${summary.unpaidLabor} 位`,
    amount: summary.unpaidLaborAmount,
    opens: pathTarget(caseData.id, focusPath(caseData, 'unpaidLabor')),
    like: 'unpaidLabor',
  }))
}

function crewClaimsAlert({ summary }: Case): CaseAlert[] {
  return onlyWhen(summary.pendingCrewClaims, () => ({
    key: 'crewClaims',
    title: `師傅請款 ${summary.pendingCrewClaims} 筆`,
    opens: { section: crewClaimsAnchor },
    like: 'crewClaims',
    timing: '待核對',
    until: crewClaimsAnchor,
  }))
}

function designStepAlerts({ summary }: Case): CaseAlert[] {
  return (summary.designStepsDue ?? []).map((step) => ({
    key: `design-step-${step.dueOn}-${step.name}`,
    title: `設計時程：${step.name}`,
    opens: { tab: 'design-steps' },
    like: 'designSteps',
    dueOn: step.dueOn,
    line: { kind: 'design-step', all: '設計時程', name: `設計時程：${step.name}`, short: step.name, detail: '' },
  }))
}

function warrantyAlerts({ warranty }: Case): CaseAlert[] {
  return warranty?.status === 'expiring'
    ? [
        {
          key: 'warranty',
          title: '保固快到期，邀業主檢查',
          opens: { section: warrantyCheckinAnchor },
          like: 'warrantyCheckin',
          dueOn: warranty.endsOn,
          timing: warranty.daysLeft === 0 ? '今天' : `剩 ${warranty.daysLeft} 天`,
        },
      ]
    : []
}

function invoiceAlert({ summary }: Case): CaseAlert[] {
  return onlyWhen(summary.invoiceReady, () => ({
    key: 'invoiceReady',
    title: `可以開發票了 ${summary.invoiceReady} 筆收款`,
    opens: { to: '/money#uninvoiced' },
    like: 'invoiceReady',
  }))
}

function waitingClientAlert(focus: TodayFocus): AlertSource {
  return ({ summary }, today) => onlyWhen(focusCounts[focus](summary, today), () => ({ ...waitingClientRow(summary, today), like: focusCounts.clientLate(summary, today) > 0 ? 'clientLate' : focus }))
}

function waitingClientRow(summary: CaseSummary, today: string): CaseAlert {
  const waiting = clientTodosWaiting(summary)
  const unsent = unsentInSummaries([summary])
  const unsentNotes = unsentParts(unsent)
  const reminds = remindCount(summary, today) + drawingRemindCount(summary)
  const overdue = summary.overdueClientTodos ?? 0
  return {
    key: 'waitingClient',
    title: waiting > 0 || unsentNotes.length === 0 ? `等業主處理 ${Math.max(waiting, reminds)} 件` : unsentTitle(unsent),
    note: [reminds > 0 && `該提醒 ${reminds} 件`, ...(waiting > 0 ? unsentNotes : [])].filter(Boolean).join('・') || undefined,
    opens: { section: waitingClientAnchor },
    overdue: overdue > 0,
    timing: overdue > 0 ? `${overdue} 件逾期` : undefined,
    until: waitingClientAnchor,
  }
}

export const homeTaskAlerts: Record<TaskGroup, AlertSource | NotOnCasePage> = {
  crewIssuesWaiting: countedAlert('crewIssuesWaiting'),
  crewChangeDrafts: countedAlert('crewChangeDrafts'),
  crewResults: countedAlert('crewResults'),
  crewReschedules: crewDayAlert('crewReschedules'),
  standInAnswers: crewDayAlert('standInAnswers'),
  crewDatesUntold: crewDayAlert('crewDatesUntold'),
  crewFixes: (caseData, today) => countedAlert('crewFixes', { dueOn: dueDay('crewFixes', caseData, today), timing: '' })(caseData, today),
  delayRisk: delayRiskAlert,
  payables: payablesAlert,
  billing: billingReadyAlert,
  overpayments: overpaymentAlert,
  crewIssues: countedAlert('crewIssues'),
  drawingUpdates: drawingUpdateAlert,
  crewReadiness: readinessAlert,
  selectionsToOrder: selectionOrderAlert,
  unsentShares: waitingClientAlert('unsentShares'),
  remind: waitingClientAlert('remind'),
  drawings: waitingClientAlert('drawings'),
  selectionsToRedo: countedAlert('selectionsToRedo'),
  selectionsToPrice: countedAlert('selectionsToPrice'),
  changeDrafts: countedAlert('changeDrafts'),
  changeShifts: countedAlert('changeShifts'),
  quoteCredit: countedAlert('quoteCredit'),
  designSteps: designStepAlerts,
  leads: { notOnCasePage: '洽談多久沒動是整份名單的提醒，案件裡沒有對應要做的事' },
  crewWeek: { notOnCasePage: '一位師傅跨好幾案只傳一則，到「傳下週行程」一次處理' },
  clientItems: waitingClientAlert('clientItems'),
  materialOrders: materialOrdersAlert,
  crewClaims: crewClaimsAlert,
  crewPrices: countedAlert('crewPrices'),
  workOrders: countedAlert('workOrders', { timing: '等你回覆' }),
  addedWork: countedAlert('addedWork'),
  crewDone: countedAlert('crewDone'),
  crewPayUnset: countedAlert('crewPayUnset'),
  unpaidLabor: unpaidLaborAlert,
  clientReplies: clientReplyAlerts,
  samplesDue: { notOnCasePage: '樣品按廠商還，一家可能有好幾案的，到「借來的樣品」一次處理' },
  archivedReplies: { notOnCasePage: '封存的案件不在首頁的案件清單裡，才另外列一項；案件頁照原本的匯款、提問與報修列' },
  stopNotice: { notOnCasePage: '停工公告一次通知所有案件，在公告頁處理；案件頁的停工日另有一列' },
  resume: { notOnCasePage: '復工確認在公告頁一次處理；進場前師傅沒確認會列在「進場前還缺東西」' },
  warrantyCheckin: warrantyAlerts,
  crewInsurance: countedAlert('crewInsurance'),
  keysToCollect: countedAlert('keysToCollect'),
  weeklyReport: (caseData, today) => countedAlert('weeklyReport', { note: weeklySentText(caseData.summary) || undefined })(caseData, today),
  feedback: countedAlert('feedback'),
  invoiceReady: invoiceAlert,
  overduePayments: overduePaymentsAlert,
  transferReports: transferReportsAlert,
  clientLate: waitingClientAlert('clientLate'),
  todos: dueTodosAlert,
  crewRequests: crewRequestsAlert,
  crewReports: crewReportsAlert,
  defectReports: countedAlert('defectReports', { timing: '等你回覆' }),
  repairs: repairAlert,
  punch: punchAlert,
  lateFinish: lateFinishAlert,
  overdueDeposits: overdueDepositsAlert,
  depositDates: depositDatesAlert,
  permit: permitAlert,
  changeTotal: changeTotalAlert,
  profitDrop: countedAlert('profitDrop'),
  noticeOutdated: countedAlert('noticeOutdated'),
}

function otherWaitingAlert({ summary }: Case, today: string): CaseAlert[] {
  return onlyWhen(clientTodosWaiting(summary), () => waitingClientRow(summary, today))
}

function crewRequestsAlert({ summary }: Case): CaseAlert[] {
  return onlyWhen(summary.openCrewRequests, () => ({
    key: 'crewRequests',
    title: `師傅要的東西 ${summary.openCrewRequests} 項`,
    opens: { section: crewRequestsAnchor },
    like: 'crewRequests',
    until: crewRequestsAnchor,
  }))
}

function dueTodosAlert({ summary }: Case, today: string): CaseAlert[] {
  const late = Boolean(summary.overdueTodos)
  return onlyWhen(summary.todosDue, () => ({
    key: 'dueTodos',
    title: `待辦 ${summary.todosDue} 件`,
    opens: { section: caseTodosAnchor },
    like: 'todos',
    dueOn: late ? undefined : today,
    overdue: late,
    timing: late ? '已逾期' : undefined,
    until: caseTodosAnchor,
  }))
}

function repairAlert({ summary }: Case): CaseAlert[] {
  return onlyWhen(summary.openRepairs, () => ({ key: 'repairs', title: `業主報修 ${summary.openRepairs} 項`, opens: { tab: 'punch' }, like: 'repairs' }))
}

function punchAlert({ summary }: Case): CaseAlert[] {
  return onlyWhen(summary.openPunchItems, () => ({ key: 'punch', title: `驗收缺失 ${summary.openPunchItems} 項`, opens: { tab: 'punch' }, like: 'punch' }))
}

function lateFinishAlert(caseData: Case, today: string): CaseAlert[] {
  return onlyWhen(daysPastFinish(caseData, today), () => ({ key: 'lateFinish', title: '超過預計完工日', opens: { tab: 'schedule' }, like: 'lateFinish', dueOn: caseData.finishOn }))
}

function crewReportsAlert({ summary }: Case): CaseAlert[] {
  const listedAsRisk = (summary.delayRisks ?? []).some((risk) => risk.kind === 'unreported')
  return onlyWhen(summary.overdueCrewReports && !listedAsRisk, () => ({
    key: 'crewReports',
    title: `師傅沒回報完工 ${summary.overdueCrewReports} 組`,
    opens: { tab: 'schedule' },
    like: 'crewReports',
  }))
}

function overdueDepositsAlert({ summary }: Case): CaseAlert[] {
  return onlyWhen(summary.overdueDeposits, () => ({
    key: 'overdueDeposits',
    title: `押金到期未退 ${summary.overdueDeposits} 筆`,
    opens: { tab: 'deposits' },
    like: 'overdueDeposits',
    overdue: true,
    timing: '已逾期',
  }))
}

function depositDatesAlert({ summary }: Case): CaseAlert[] {
  return onlyWhen(summary.depositsMissingRefundDate, () => ({
    key: 'depositDates',
    title: `押金未填退還日 ${summary.depositsMissingRefundDate} 筆`,
    opens: { tab: 'deposits' },
    like: 'depositDates',
  }))
}

function permitAlert(caseData: Case): CaseAlert[] {
  const title = permitWarning(caseData)
  return onlyWhen(title, () => ({ key: 'permit', title, opens: { to: caseFormPath(caseData.id, 'permit') }, like: 'permit', timing: '更新進度' }))
}

function changeTotalAlert({ summary }: Case): CaseAlert[] {
  return summary.changeOrderWarning
    ? [{ key: 'changeTotal', title: '追加減已超過原報價 20%', note: '依定型化契約草案需業主另行同意，建議與業主確認預算。', opens: { tab: 'changes' }, like: 'changeTotal' }]
    : []
}

const caseOnlyAlerts: readonly AlertSource[] = [otherWaitingAlert]

const summarySources: readonly AlertSource[] = [...Object.values(homeTaskAlerts).filter((source) => typeof source === 'function'), ...caseOnlyAlerts]

function withDays(alert: CaseAlert, caseData: Case, today: string): CaseAlert {
  const onSite = alert.like && siteDay(alert.like, caseData, today, casePageReadiness)
  return withWait(onSite ? { ...alert, siteDay: onSite } : alert, caseData.summary, today)
}

function withWait(alert: CaseAlert, summary: CaseSummary, today: string): CaseAlert {
  const waitingDays = waitedDays(summary, alert.like, today)
  return waitingDays ? { ...alert, waitingDays, timing: alert.timing ?? waitedText(waitingDays, false) } : alert
}

export function caseSummaryAlerts(caseData: Case, today = todayInTaipei()): CaseAlert[] {
  const alerts = summarySources.flatMap((source) => source(caseData, today)).filter((alert) => !caseData.archivedAt || !alert.until)
  return alerts.filter((alert, index) => alerts.findIndex(({ key }) => key === alert.key) === index).map((alert) => withDays(alert, caseData, today))
}
