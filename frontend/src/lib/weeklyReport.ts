import type { ClientTodo, WeeklyReport } from '../api/types.ts'
import { inClientOrder } from './clientTodoList.ts'
import { withoutPassedDays } from './passedDays.ts'
import { formatMoney } from './format.ts'
import { linesOf, weekHeading } from './weekStory.ts'
import { formatDay } from './dateText.ts'
import { toCaseClient } from './myWords.ts'
import { remainingAfterReports } from './installments.ts'
import { transferPendingText } from './paymentText.ts'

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

const moreAsks = /^還有 (\d+) 項，進度頁都有列$/

export function moreAsksLine(count: number): string {
  return `還有 ${count} 項，進度頁都有列`
}

function waitingOnClient(asks: string, money: string[]): string[] {
  const lines = linesOf(asks)
  const more = lines.reduce((sum, line) => sum + Number(moreAsks.exec(line)?.[1] ?? 0), 0)
  const listed = [...bulleted(lines.filter((line) => !moreAsks.test(line)).join('\n')), ...money]
  return section(`待您處理（${listed.length + more} 項）：`, more > 0 ? [...listed, `另外 ${more} 項，進度頁都有列`] : listed)
}

function section(heading: string, lines: string[]): string[] {
  return lines.length > 0 ? ['', heading, ...lines] : []
}

export function weeklyMessage(caseData: MessageCase, report: WeeklyReport, todos: ClientTodo[], url: string, today: string): string {
  const { week, days } = weekHeading(report)
  return toCaseClient(caseData, [
    `「${caseData.name}」${week}（${days}）的進度：`,
    ...[report.words, report.progress].filter(Boolean),
    ...section('這週：', bulleted(report.done)),
    ...section('接下來：', bulleted(report.coming)),
    ...waitingOnClient(withoutPassedDays(report.asks, today), inClientOrder(todos.filter(isMoneyTodo), today).map(moneyLine)),
    '',
    `${report.photos.length > 0 ? '照片和完整進度' : '完整進度'}：${url}`,
    '',
    '有問題隨時跟我說，謝謝！',
  ].join('\n'))
}
