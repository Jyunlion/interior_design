import type { ClientIntake } from '../api/types.ts'
import { changeAmountText, clientGreeting, type MessageCase } from './clientMessages.ts'
import { quoteExpiresInDays } from './quoteValidity.ts'
import { formatDay } from './schedule.ts'

export const intakeReminderAfterDays = 2

type ReminderQuote = { validUntil: string; expired: boolean }

export function quoteNeedsReminder(quote: ReminderQuote, today: string): boolean {
  return Boolean(quote.validUntil) && (quote.expired || quoteExpiresInDays(quote.validUntil, today) !== null)
}

export function quoteReminderMessage(caseData: MessageCase, quote: ReminderQuote, link: string): string {
  const greeting = clientGreeting(caseData)
  if (quote.expired) {
    return `${greeting}，之前傳給您的報價有效期限到 ${formatDay(quote.validUntil)}，已經過期了。想請問您還有在考慮嗎？如果需要，我可以依現在的材料與工資幫您更新一份報價；內容沒問題的話也可以幫您延長期限，有任何想調整的地方都歡迎跟我說，謝謝！`
  }
  return `${greeting}，之前傳給您的報價有效到 ${formatDay(quote.validUntil)}，如果有任何想調整的地方歡迎跟我說，確認沒問題的話可以點連結簽名：\n${link}`
}

export function intakeNeedsReminder(intake: Pick<ClientIntake, 'status' | 'createdAt'>, now: Date): boolean {
  const since = now.getTime() - intakeReminderAfterDays * 24 * 60 * 60 * 1000
  return intake.status === 'waiting' && new Date(intake.createdAt).getTime() <= since
}

export function intakeReminderMessage(label: string, link: string): string {
  const greeting = label ? `${label}您好` : '您好'
  return `${greeting}，之前傳給您的裝修需求調查不知道方便填了嗎？大約 3 分鐘就能填完，見面時就能直接討論細節；如果還在考慮或有任何問題，也歡迎直接跟我說：\n${link}`
}

type ReminderChangeOrder = { label: string; total: number; replyBy: string; extraDays: number }

export function changeOrderNeedsReminder(order: { status?: string; replyBy: string }, today: string): boolean {
  return (order.status === undefined || order.status === 'sent') && Boolean(order.replyBy) && order.replyBy < today
}

export function changeOrderReminderMessage(caseData: MessageCase, order: ReminderChangeOrder, link: string): string {
  const delay = order.extraDays > 0 ? `，完工日會延後 ${order.extraDays} 天` : ''
  return `${clientGreeting(caseData)}，之前傳給您的變更單「${order.label}」回覆期限是 ${formatDay(order.replyBy)}，不知道您看過了嗎？這張變更單${changeAmountText(order.total)}${delay}。有任何疑問或想調整的地方都歡迎跟我說，確認沒問題的話可以點連結簽名：\n${link}`
}

export function remindedOnText(iso: string | null | undefined, count = 0): string {
  if (!iso) {
    return ''
  }
  const [, month, day] = new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Asia/Taipei' }).split('-').map(Number)
  const times = count > 0 ? `・共 ${count} 次` : ''
  return `上次提醒 ${month}/${day}${times}`
}
