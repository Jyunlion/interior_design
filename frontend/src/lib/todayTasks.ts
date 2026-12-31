import { selectionPricesLabel } from './selectionPrices.ts'
import type { ArchivedReply, BorrowedDue, Case, CaseSummary, OpenOverpayment, Payable, StaleLead, StopNotice, Todo } from '../api/types.ts'
import { archivedRepliesTask } from './archivedReplies.ts'
import { formatMoney, todayInTaipei } from './format.ts'
import { unsentDetail, unsentInSummaries, unsentTitle } from './unsentShares.ts'
import { caseTodosAnchor, daysBetween, dueLabel } from './todos.ts'
import { leadsPath, leadTitle } from './leads.ts'
import { borrowedPath } from './borrowedPath.ts'
import { delayRiskCount, delayRiskSummary } from './delayRisk.ts'
import { crewWeekPath } from './crewWeek.ts'
import { permitWarning } from './permitWarning.ts'
import { daysPastFinish } from './plannedDates.ts'
import { homeReadiness, readinessCaseList, readinessDetail, readinessPath } from './crewReadiness.ts'
import { dueSelectionTitle, dueSelectionTiming } from './selectionDecisions.ts'
import { unseenChangesText, unseenCrewCount, unseenCrewsLabel } from './drawingUpdates.ts'
import { formatDay, formatDayRange } from './dateText.ts'
import { materialOrdersPagePath, billingDuePath, clientRefundsPath, caseFormPath } from './casePlaces.ts'
import { noticeStatus, unconfirmedResumeCrews, unsentCases } from './stopNoticeStatus.ts'
import { materialOrderAlertCount } from './summaryCounts.ts'
import type { TaskGroup } from './taskOrder.ts'
import { todayTaskOrder } from './taskOrder.ts'
import type { TodayFocus } from './caseFocus.ts'
import { clientReplyCount, crewClaimCount, clientItemsDueCount, transferReportCount, laterDecisions, drawingRemindCount, materialChaseCount, unpaidLaborCount, warrantyCheckinDueCount, crewInsuranceDueCount, designStepsDueCount, selectionsToOrderCount, crewDoneToConfirmCount, singleCasePaths, focusCounts, focusLabels, focusUnits, warrantyLeftText, focusReason } from './caseFocus.ts'

export type TodayTask = {
  key: 'billing' | 'payables' | 'overpayments' | 'invoiceReady' | 'leads' | 'crewWeek' | 'samplesDue' | 'archivedReplies' | 'todos' | 'lateFinish' | 'permit' | `stopNotice-${number}` | `resume-${number}` | TodayFocus
  label: string
  detail: string
  to?: string
}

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

function drawingsWaitingText(drawings: CaseCount[]): string {
  const waiting = drawings.reduce((sum, { c }) => sum + (c.summary.drawingsWaiting ?? 0), 0)
  return waiting > total(drawings) ? `・共 ${waiting} 份在等業主` : ''
}

function caseTask(key: TodayFocus, entries: CaseCount[], label: string, suffix = ''): TodayTask {
  const cases = entries.map((entry) => entry.c)
  const detail = caseNames(cases) + suffix
  return cases.length === 1 ? { key, label, detail, to: singleCasePaths[key](cases[0]) } : { key, label, detail }
}

const countedTasks = ['crewIssuesWaiting', 'crewChangeDrafts', 'crewResults', 'crewIssues', 'selectionsToRedo', 'selectionsToPrice', 'changeDrafts', 'changeShifts', 'quoteCredit', 'transferReports', 'crewPrices', 'workOrders', 'addedWork', 'crewReports', 'defectReports', 'repairs', 'punch', 'overdueDeposits', 'depositDates', 'noticeOutdated'] as const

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

function permitDue(c: Case): string {
  return permitWarning(c) && (c.permitStage === 'approved' ? '待申請竣工查驗' : '尚未取得裝修許可')
}

function lateFinishTasks(cases: Case[], today: string): TodayTask[] {
  const late = cases.map((c) => ({ c, days: daysPastFinish(c, today) })).filter(({ days }) => days > 0)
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
  return [waiting.length === 1 ? { key: 'permit', label: permitDue(only), detail: only.name, to: caseFormPath(only.id, 'permit') } : { key: 'permit', label: `裝修許可要辦 ${waiting.length} 案`, detail: caseNames(waiting) }]
}

function reasonTask(key: 'crewReschedules' | 'standInAnswers' | 'crewDatesUntold' | 'crewFixes' | 'overduePayments' | 'clientLate' | 'crewRequests' | 'changeTotal' | 'profitDrop', cases: Case[], unit: string, today: string): TodayTask[] {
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
  archivedReplies: ArchivedReply[] = [],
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
  if (archivedReplies.length > 0) {
    tasks.push(archivedRepliesTask(archivedReplies))
  }
  tasks.push(...reasonTask('crewReschedules', cases, '組', today))
  tasks.push(...reasonTask('standInAnswers', cases, '位', today))
  tasks.push(...reasonTask('crewDatesUntold', cases, '組', today))
  tasks.push(...reasonTask('crewFixes', cases, '件', today))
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
  const payUnset = countsBy(cases, focusCounts.crewPayUnset)
  if (payUnset.length > 0) {
    tasks.push(caseTask('crewPayUnset', payUnset, `${focusLabels.crewPayUnset} ${total(payUnset)} 位`))
  }
  const insurance = countsBy(cases, crewInsuranceDueCount)
  if (insurance.length > 0) {
    const crewCount = new Set(insurance.flatMap((entry) => entry.c.summary.crewInsuranceContactIds ?? [])).size
    tasks.push(caseTask('crewInsurance', insurance, `${focusLabels.crewInsurance} ${crewCount || total(insurance)} 位`))
  }
  const keysOut = countsBy(cases, focusCounts.keysToCollect)
  if (keysOut.length > 0) {
    tasks.push(caseTask('keysToCollect', keysOut, keysOut.length === 1 ? focusReason(keysOut[0].c, 'keysToCollect') : `${focusLabels.keysToCollect} ${total(keysOut)} 位`))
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
