import type { ClientTodo, WeeklyReport } from '../api/types.ts'
import { clientGreeting } from './clientMessages.ts'
import { inClientOrder } from './clientTodoList.ts'
import { formatMoney } from './format.ts'
import { remainingAfterReports, transferPendingText } from './payments.ts'
import { formatDay } from './schedule.ts'
import { linesOf, weekHeading } from './weekStory.ts'

type MessageCase = { name: string; clientName: string }

const moneyKinds = new Set<ClientTodo['kind']>(['payment', 'design_fee', 'advance', 'settlement'])

export function isMoneyTodo(todo: Pick<ClientTodo, 'kind'>): boolean {
  return moneyKinds.has(todo.kind)
}

function dueNote(todo: ClientTodo): string {
  if (!todo.dueOn) {
    return ''
  }
  return todo.overdue ? `（付款期限 ${formatDay(todo.dueOn)}已過）` : `，請於 ${formatDay(todo.dueOn)}前付款`
}

export function moneyLine(todo: ClientTodo): string {
  const amount = todo.amount ? ` ${formatMoney(todo.amount)}` : ''
  if (todo.kind === 'settlement') {
    return `・${todo.title}${amount}，請確認`
  }
  const label = todo.label ?? todo.title
  if (!todo.transferReported) {
    return `・${label}${amount}${dueNote(todo)}`
  }
  const remaining = remainingAfterReports(todo.amount ?? 0, todo.reportedAmount, todo.transferReported)
  if (remaining <= 0) {
    return `・${label} ${transferPendingText(todo.reportedAmount)}`
  }
  return `・${label} 尚差 ${formatMoney(remaining)}（已回報匯款 ${formatMoney(todo.reportedAmount ?? 0)} 等待確認）${dueNote(todo)}`
}

const bulleted = (text: string) => linesOf(text).map((line) => (line.startsWith('・') ? line : `・${line}`))

function section(heading: string, lines: string[]): string[] {
  return lines.length > 0 ? ['', heading, ...lines] : []
}

export function weeklyMessage(caseData: MessageCase, report: WeeklyReport, todos: ClientTodo[], url: string, today: string): string {
  const { week, days } = weekHeading(report)
  const waiting = [...bulleted(report.asks), ...inClientOrder(todos.filter(isMoneyTodo), today).map(moneyLine)]
  return [
    `${clientGreeting(caseData)}，「${caseData.name}」${week}（${days}）的進度：`,
    ...[report.words, report.progress].filter(Boolean),
    ...section('這週：', bulleted(report.done)),
    ...section('接下來：', bulleted(report.coming)),
    ...section(`待您處理（${waiting.length} 項）：`, waiting),
    '',
    `${report.photos.length > 0 ? '照片和完整進度' : '完整進度'}：${url}`,
    '',
    '有問題隨時跟我說，謝謝！',
  ].join('\n')
}
