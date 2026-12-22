import type { Case, CaseClientTodo, CrewClaim, CrewRequest, Todo, Warranty } from '../api/types.ts'
import { caseStage, waitingClientAnchor } from './attention.ts'
import type { CaseAlert } from './caseAlerts.ts'
import { billedKinds, clientTodoActions, clientTodoDetail, waitingText } from './clientTodoText.ts'
import { crewClaimsAnchor } from './crewClaims.ts'
import { crewRequestsAnchor, requestSummary } from './crewRequests.ts'
import { drawingUpdatesPath, unseenCrewCount, unseenDrawingText } from './drawingUpdates.ts'
import { formatMoney, todayInTaipei } from './format.ts'
import { permitNotice } from './permit.ts'
import { addDays, formatDay } from './schedule.ts'
import { dueSelectionTitle } from './selectionOrders.ts'
import { clientRefundsPath, overpaymentLabel } from './settlement.ts'
import { focusCounts, focusLabels, focusPath, type TodayFocus } from './todayTasks.ts'
import { caseTodosAnchor } from './todos.ts'
import { warrantyCheckinAnchor } from './warranty.ts'

const todoWindowDays = 7

const standstills: readonly [TodayFocus, string][] = [
  ['crewIssuesWaiting', '件'],
  ['crewChangeDrafts', '張'],
  ['crewResults', '件'],
]

function standstillAlerts(caseData: Case): CaseAlert[] {
  return standstills
    .map(([focus, unit]) => ({ focus, unit, count: focusCounts[focus](caseData.summary) }))
    .filter(({ count }) => count > 0)
    .map(({ focus, unit, count }) => ({
      key: focus,
      title: `${focusLabels[focus]} ${count} ${unit}`,
      opens: { to: focusPath(caseData, focus) },
      like: focus,
      standstill: true,
    }))
}

function moneyAlerts({ id, summary }: Case): CaseAlert[] {
  const alerts: CaseAlert[] = []
  const reported = summary.pendingTransferReports ?? 0
  if (reported > 0) {
    alerts.push({ key: 'transfers', title: `業主已回報匯款，待確認${reported > 1 ? `（${reported} 筆）` : ''}`, opens: { tab: 'payments' }, like: 'billing', money: true })
  }
  if (summary.overduePaymentsCount > 0) {
    alerts.push({ key: 'overduePayments', title: `請款逾期未付 ${summary.overduePaymentsCount} 筆`, opens: { tab: 'payments' }, like: 'billing', overdue: true, timing: '已逾期', money: true })
  }
  if (summary.overpaymentDue) {
    alerts.push({ key: 'overpayment', title: overpaymentLabel(summary.overpaymentDue), opens: { to: clientRefundsPath(id) }, like: 'overpayments', timing: '記錄退款', money: true })
  }
  return alerts
}

function permitAlert(caseData: Case): CaseAlert[] {
  const stage = caseStage(caseData)
  const notice = permitNotice(caseData.permitStage, stage === 'building', stage === 'done')
  return caseData.needsPermit && notice.warning ? [{ key: 'permit', title: notice.text, opens: { to: `/cases/${caseData.id}/edit` }, timing: '更新進度' }] : []
}

function changeTotalAlert({ summary }: Case): CaseAlert[] {
  return summary.changeOrderWarning
    ? [{ key: 'changeTotal', title: '追加減已超過原報價 20%', note: '依定型化契約草案需業主另行同意，建議與業主確認預算。', opens: { tab: 'changes' } }]
    : []
}

function warrantyAlerts(warranty: Warranty | null): CaseAlert[] {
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

function designStepAlerts({ summary }: Case): CaseAlert[] {
  return (summary.designStepsDue ?? []).map((step) => ({
    key: `design-step-${step.dueOn}-${step.name}`,
    title: `設計時程：${step.name}`,
    opens: { tab: 'design-steps' },
    like: 'designSteps',
    dueOn: step.dueOn,
  }))
}

function drawingUpdateAlert({ id, summary }: Case): CaseAlert[] {
  const unseen = summary.unseenDrawings ?? []
  if (unseen.length === 0) {
    return []
  }
  const today = todayInTaipei()
  const soonest = unseen.map((drawing) => drawing.startsOn).sort()[0]
  const working = soonest <= today
  return [
    {
      key: 'drawingUpdates',
      title: `${focusLabels.drawingUpdates} ${unseenCrewCount(summary)} 組`,
      note: unseenDrawingText(unseen),
      opens: { to: drawingUpdatesPath(id, unseen) },
      like: 'drawingUpdates',
      dueOn: working ? today : soonest,
      timing: working ? '施工中' : `${formatDay(soonest)}進場`,
    },
  ]
}

function selectionOrderAlert(caseData: Case): CaseAlert[] {
  const due = caseData.summary.selectionsToOrder ?? []
  if (due.length === 0) {
    return []
  }
  const [{ orderBy, trade, crewStartsOn }] = due
  return [
    {
      key: 'selectionsToOrder',
      title: dueSelectionTitle(due),
      note: orderBy ? '最晚下訂日' : '還沒填交期',
      opens: { to: focusPath(caseData, 'selectionsToOrder') },
      like: 'selectionsToOrder',
      dueOn: orderBy || undefined,
      timing: orderBy ? undefined : `${trade} ${formatDay(crewStartsOn)}進場`,
    },
  ]
}

const summaryAlertSources: readonly ((caseData: Case) => CaseAlert[])[] = [
  standstillAlerts,
  moneyAlerts,
  permitAlert,
  changeTotalAlert,
  designStepAlerts,
  drawingUpdateAlert,
  selectionOrderAlert,
  (caseData) => warrantyAlerts(caseData.warranty),
]

export function caseSummaryAlerts(caseData: Case): CaseAlert[] {
  return summaryAlertSources.flatMap((source) => source(caseData))
}

function sum(entries: { amount?: number }[]): number {
  return entries.reduce((total, entry) => total + (entry.amount ?? 0), 0)
}

function earliest(todos: CaseClientTodo[]): string | undefined {
  return todos.map((todo) => todo.dueOn ?? '').filter(Boolean).sort()[0]
}

function billedNote(main: CaseClientTodo[], later: CaseClientTodo[]): string {
  const unopened = main.filter((todo) => !todo.unsent && !todo.openedAt).length
  const waiting = main.length === 1 ? waitingText(main[0]) : unopened > 0 ? `${unopened} 筆業主還沒開連結` : ''
  return [waiting, later.length > 0 ? `另有 ${later.length} 筆 ${formatMoney(sum(later))} 還沒到期` : ''].filter(Boolean).join('・')
}

function billedAlert(billed: CaseClientTodo[]): CaseAlert[] {
  if (billed.length === 0) {
    return []
  }
  const overdue = billed.filter((todo) => todo.overdue)
  const main = overdue.length > 0 ? overdue : billed
  const later = billed.filter((todo) => !main.includes(todo))
  return [
    {
      key: overdue.length > 0 ? 'overduePayments' : 'payments',
      title: overdue.length > 0 ? `請款逾期未付 ${main.length} 筆` : `等業主付款 ${main.length} 筆`,
      amount: sum(main),
      note: billedNote(main, later),
      opens: { tab: 'payments' },
      like: 'billing',
      dueOn: earliest(main),
      overdue: overdue.length > 0,
      money: true,
    },
  ]
}

function clientTodoTitle(todo: CaseClientTodo): string {
  if (todo.kind === 'task') {
    return `等業主：${todo.title}`
  }
  return todo.unsent ? '連結還沒傳給業主' : `等業主${clientTodoActions[todo.kind]}`
}

function clientTodoTiming(todo: CaseClientTodo): string | undefined {
  if (todo.dueOn) {
    return todo.overdue && (todo.kind === 'quote' || todo.kind === 'design_agreement') ? '已過期' : undefined
  }
  return todo.waitingDays > 0 ? `已等 ${todo.waitingDays} 天` : undefined
}

export function clientTodoAlerts(todos: CaseClientTodo[]): CaseAlert[] {
  const billed = todos.filter((todo) => billedKinds.includes(todo.kind) && !todo.transferReported)
  const others = todos.filter((todo) => !billedKinds.includes(todo.kind))
  return [
    ...billedAlert(billed),
    ...others.map((todo) => ({
      key: `client-${todo.kind}-${todo.targetId}`,
      title: clientTodoTitle(todo),
      note: todo.kind === 'task' ? undefined : clientTodoDetail(todo),
      opens: { section: waitingClientAnchor } as const,
      like: 'remind' as const,
      dueOn: todo.dueOn || undefined,
      overdue: todo.overdue,
      timing: clientTodoTiming(todo),
    })),
  ]
}

export function dueTodoAlerts(todos: Todo[], today: string): CaseAlert[] {
  return todos
    .filter((todo) => !todo.doneAt && !todo.forClient && todo.dueOn && todo.dueOn <= addDays(today, todoWindowDays))
    .map((todo) => ({ key: `todo-${todo.id}`, title: `待辦：${todo.title}`, opens: { section: caseTodosAnchor } as const, dueOn: todo.dueOn }))
}

export function crewRequestAlerts(requests: CrewRequest[]): CaseAlert[] {
  return requests
    .filter((request) => request.status === 'open')
    .map((request) => ({
      key: `crew-request-${request.id}`,
      title: requestSummary(request),
      note: `師傅要的東西・${request.trade} ${request.requester}`,
      opens: { section: crewRequestsAnchor } as const,
      like: 'crewReadiness' as const,
      dueOn: request.neededOn || undefined,
    }))
}

export function crewClaimAlerts(waiting: CrewClaim[]): CaseAlert[] {
  return waiting.length > 0
    ? [{ key: 'crewClaims', title: `師傅請款 ${waiting.length} 筆`, amount: sum(waiting), opens: { section: crewClaimsAnchor }, like: 'crewClaims', timing: '待核對', money: true }]
    : []
}

export function settlementAlerts(caseId: number, needed: boolean): CaseAlert[] {
  return needed ? [{ key: 'settlement', title: '驗收已簽，可以產生結算單了', opens: { to: `/cases/${caseId}/settlement` }, like: 'billing', money: true }] : []
}

export function mergeCaseAlerts(summaryAlerts: CaseAlert[], reported: CaseAlert[]): CaseAlert[] {
  const replaced = new Set(reported.map((alert) => alert.key))
  return [...summaryAlerts.filter((alert) => !replaced.has(alert.key)), ...reported]
}
