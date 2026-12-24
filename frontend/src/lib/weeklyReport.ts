import type { ClientTodo, CrewAssignment, ProgressStage, SiteLog } from '../api/types.ts'
import { quantityText } from './clientItems.ts'
import { clientGreeting } from './clientMessages.ts'
import { inClientOrder } from './clientTodoList.ts'
import { formatMoney } from './format.ts'
import { remainingAfterReports, transferPendingText } from './payments.ts'
import { formatPlanDay } from './plannedDates.ts'
import { stageSummaryLine } from './progressStage.ts'
import { addDays, formatDay, formatDayRange } from './schedule.ts'
import { stopCountsText, stopDaysFromLogs } from './stopDays.ts'

type ReportCase = { name: string; clientName: string; finishOn?: string; acceptedAt?: string | null; stage?: ProgressStage | null }

export const reportDays = 7

export const maxTodoLines = 5

type ReportExtras = { todos?: ClientTodo[]; progressUrl?: string }

export function logsThisWeek(logs: SiteLog[], today: string): SiteLog[] {
  const from = addDays(today, 1 - reportDays)
  return logs
    .filter((log) => !log.fromIntake && from <= log.logDate && log.logDate <= today)
    .sort((a, b) => a.logDate.localeCompare(b.logDate) || a.id - b.id)
}

export function comingUp(assignments: CrewAssignment[], today: string): CrewAssignment[] {
  const until = addDays(today, reportDays)
  return assignments
    .filter((a) => a.endsOn > today && a.startsOn <= until)
    .sort((a, b) => a.startsOn.localeCompare(b.startsOn) || a.id - b.id)
}

function logLine(log: SiteLog): string {
  const summary = log.summary
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .join('；')
  const concealed = log.concealedWork ? '（隱蔽工程已拍照留存）' : ''
  return `・${formatDay(log.logDate)} ${summary}${concealed}`
}

function assignmentLine(assignment: CrewAssignment, today: string): string {
  const startsOn = assignment.startsOn > today ? assignment.startsOn : addDays(today, 1)
  return `・${formatDayRange(startsOn, assignment.endsOn)} ${assignment.trade}`
}

function dueNote(todo: ClientTodo, action: string): string {
  if (!todo.dueOn) {
    return ''
  }
  return todo.overdue ? `（${action}期限 ${formatDay(todo.dueOn)}已過）` : `，請於 ${formatDay(todo.dueOn)}前${action}`
}

function paymentLine(todo: ClientTodo, amount: string): string {
  const label = todo.label ?? todo.title
  if (!todo.transferReported) {
    return `・${label}${amount}${dueNote(todo, '付款')}`
  }
  const remaining = remainingAfterReports(todo.amount ?? 0, todo.reportedAmount, todo.transferReported)
  if (remaining <= 0) {
    return `・${label} ${transferPendingText(todo.reportedAmount)}`
  }
  return `・${label} 尚差 ${formatMoney(remaining)}（已回報匯款 ${formatMoney(todo.reportedAmount ?? 0)} 等待確認）${dueNote(todo, '付款')}`
}

export function todoLine(todo: ClientTodo): string {
  const amount = todo.amount ? ` ${formatMoney(todo.amount)}` : ''
  switch (todo.kind) {
    case 'quote':
      return `・${todo.title}${amount}，請確認`
    case 'change_order':
      return `・變更單 ${todo.title}${dueNote(todo, '回覆')}`
    case 'payment':
    case 'design_fee':
    case 'advance':
      return paymentLine(todo, amount)
    case 'selections':
      return `・選材確認（${todo.count ?? 0} 項待選）`
    case 'meeting':
      return `・會議紀錄 ${todo.title}，請確認`
    case 'proposal':
      return `・設計提案 ${todo.title}，請選方案`
    case 'needs':
      return '・需求清單，請看有沒有漏掉並確認'
    case 'outlets':
      return '・開關插座表，請看數量和高度並確認'
    case 'cabinets':
      return '・櫃體表，請看尺寸和材質並確認'
    case 'design_agreement':
    case 'construction_contract':
      return `・${todo.title}${amount}，請簽名`
    case 'acceptance':
      return '・完工驗收簽名'
    case 'settlement':
      return `・${todo.title}${amount}，請確認`
    case 'drawing':
      return `・圖面 ${todo.title}，請簽名確認`
    case 'task':
      return `・${todo.title}${dueNote(todo, '完成')}`
    case 'client_item':
      return `・自備品 ${todo.title}${quantityText(todo.count ?? 1)}${dueNote(todo, '送到工地')}`
    case 'item_sizes':
      return `・家電家具尺寸還有 ${todo.count ?? 0} 項，請在進度連結填`
    case 'feedback':
      return '・完工回饋（有空時留下評分與幾句話）'
    case 'handover':
      return '・交屋點交：逐項確認收到後簽名'
  }
}

export function todoSection(todos: ClientTodo[]): string[] {
  if (todos.length === 0) {
    return []
  }
  const shown = todos.length > maxTodoLines ? todos.slice(0, maxTodoLines - 1) : todos
  const lines = [`待您處理（${todos.length} 項）：`, ...shown.map(todoLine)]
  if (shown.length < todos.length) {
    lines.push(`・…等 ${todos.length} 項`)
  }
  return lines
}

function linkSection({ todos = [], progressUrl }: ReportExtras, today: string): string[] {
  const section = todoSection(inClientOrder(todos, today))
  if (progressUrl) {
    section.push(`${todos.length > 0 ? '請點連結查看與確認' : '完整進度與照片'}：${progressUrl}`)
  }
  return section.length > 0 ? ['', ...section] : []
}

export function weeklyReport(caseData: ReportCase, logs: SiteLog[], assignments: CrewAssignment[], today: string, extras: ReportExtras = {}): string {
  const greeting = clientGreeting(caseData)
  const range = formatDayRange(addDays(today, 1 - reportDays), today)
  const lines = [`${greeting}，「${caseData.name}」本週（${range}）施工進度：`]
  const recent = logsThisWeek(logs, today)
  lines.push(...(recent.length > 0 ? recent.map(logLine) : ['・本週沒有施工']))
  const stops = stopDaysFromLogs(recent)
  if (stops.length > 0) {
    lines.push(`本週停工 ${stops.length} 天（${stopCountsText(stops)}）`)
  }
  if (caseData.stage) {
    lines.push('', stageSummaryLine(caseData.stage))
  }
  const upcoming = comingUp(assignments, today)
  if (upcoming.length > 0) {
    lines.push('', '接下來一週預定：', ...upcoming.map((a) => assignmentLine(a, today)))
  }
  if (caseData.finishOn && !caseData.acceptedAt && today <= caseData.finishOn) {
    lines.push('', `預計 ${formatPlanDay(caseData.finishOn)} 完工。`)
  }
  lines.push(...linkSection(extras, today), '', '有問題隨時跟我說，謝謝！')
  return lines.join('\n')
}
