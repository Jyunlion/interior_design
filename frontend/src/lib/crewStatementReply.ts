import type { CrewStatementReply } from '../api/types.ts'
import { formatMoney } from './format.ts'

export function replySummary(reply: CrewStatementReply): string {
  return reply.status === 'ok' ? '對帳無誤' : `對帳有疑問：${reply.note}`
}

export function replyTotals(reply: CrewStatementReply): string {
  return `回覆時已付 ${formatMoney(reply.paidTotal)}・未付 ${formatMoney(reply.unpaidTotal)}`
}
