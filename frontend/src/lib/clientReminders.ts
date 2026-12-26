import type { MeetingNote, OpenDecision } from '../api/types.ts'
import { followUpDays } from './attention.ts'
import { monthDay, taipeiDay, formatDay } from './dateText.ts'
import { quoteExpiresInDays } from './quoteValidity.ts'
import { formatMoney, todayInTaipei, changeAmountText } from './format.ts'
import { toClient, toCaseClient } from './myWords.ts'
import { datedDecisions } from './selectionDecisions.ts'
import type { MessageCase } from './myWords.ts'

type ReminderQuote = { validUntil: string; expired: boolean }

export function expiryNeedsReminder(quote: ReminderQuote, today: string): boolean {
  return Boolean(quote.validUntil) && (quote.expired || quoteExpiresInDays(quote.validUntil, today) !== null)
}

export function quoteReminderMessage(caseData: MessageCase, quote: ReminderQuote, link: string): string {
  if (quote.expired) {
    return toCaseClient(caseData, `之前傳給您的報價有效期限到 ${formatDay(quote.validUntil)}，已經過期了。想請問您還有在考慮嗎？如果需要，我可以依現在的材料與工資幫您更新一份報價；內容沒問題的話也可以幫您延長期限，有任何想調整的地方都歡迎跟我說，謝謝！`, 'waiting')
  }
  const deadline = quote.validUntil ? `有效到 ${formatDay(quote.validUntil)}` : '不知道您看過了嗎'
  return toCaseClient(caseData, `之前傳給您的報價${deadline}，如果有任何想調整的地方歡迎跟我說，確認沒問題的話可以點連結簽名：\n${link}`, 'waiting')
}

export function portfolioReminder(link: string): string {
  return link && `\n之前傳給您的作品集也可以再看看：\n${link}`
}

export function intakeReminderMessage(label: string, link: string, portfolioLink = ''): string {
  return toClient(label, `之前傳給您的裝修需求調查不知道方便填了嗎？大約 3 分鐘就能填完，見面時就能直接討論細節；如果還在考慮或有任何問題，也歡迎直接跟我說：\n${link}${portfolioReminder(portfolioLink)}`, 'waiting')
}

type ReminderChangeOrder = { label: string; total: number; extraDays: number }

export function changeOrderNeedsReminder(order: { status?: string; replyBy: string }, today: string): boolean {
  return (order.status === undefined || order.status === 'sent') && Boolean(order.replyBy) && order.replyBy < today
}

export function changeOrderReminderMessage(caseData: MessageCase, order: ReminderChangeOrder, link: string): string {
  const delay = order.extraDays > 0 ? `，完工日會延後 ${order.extraDays} 天` : ''
  return toCaseClient(caseData, `之前傳給您的變更單「${order.label}」，不知道您看過了嗎？這張變更單${changeAmountText(order.total)}${delay}，麻煩您儘快回覆，工地才能接著做。有任何疑問或想調整的地方都歡迎跟我說，確認沒問題的話可以點連結簽名：\n${link}`, 'waiting')
}

export function remindedOnText(iso: string | null | undefined, count = 0): string {
  if (!iso) {
    return ''
  }
  const times = count > 0 ? `・共 ${count} 次` : ''
  return `上次提醒 ${monthDay(taipeiDay(iso))}${times}`
}

export function waitedTooLong(waitingDays: number): boolean {
  return waitingDays >= followUpDays
}

export function daysWaitingSince(iso: string, today: string): number {
  return Math.round((Date.parse(today) - Date.parse(taipeiDay(iso))) / (24 * 60 * 60 * 1000))
}

export function meetingWaitingDays(note: Pick<MeetingNote, 'status' | 'sentAt' | 'shareToken'>, today: string): number | null {
  return note.status === 'sent' && note.sentAt && note.shareToken ? daysWaitingSince(note.sentAt, today) : null
}

type ReminderMeeting = Pick<MeetingNote, 'heldOn' | 'title'>

export function meetingTodoMeeting(title: string): ReminderMeeting {
  const [heldOn, ...rest] = title.split(' ')
  return { heldOn, title: rest.join(' ') }
}

export function meetingReminderMessage(caseData: MessageCase, note: ReminderMeeting, link: string): string {
  return toCaseClient(caseData, `之前傳給您 ${formatDay(note.heldOn)}「${note.title}」的會議紀錄，不知道您看過了嗎？內容如果跟您記得的有出入或想補充，都歡迎跟我說；確認沒問題的話麻煩點連結按確認，之後施工就照這份進行，謝謝！\n${link}`, 'waiting')
}

const decisionName = ({ location, item }: OpenDecision) => [location, item].filter(Boolean).join(' ')

export function selectionsReminderMessage(caseData: MessageCase, count: number, link: string, decisions: OpenDecision[] = [], today = todayInTaipei()): string {
  const dated = datedDecisions(decisions)
  if (dated.length > 0) {
    const late = dated.filter(({ by }) => by < today)
    const dayOf = ({ by }: OpenDecision) => (by < today ? (late.length < dated.length ? '：請先選這項' : '') : `：${formatDay(by)}${late.length > 0 ? '前' : ''}`)
    const undated = decisions.filter((decision) => !dated.includes(decision))
    const unnamed = count - dated.length - undated.length
    const alsoWaiting = [undated.map(decisionName).join('、'), unnamed > 0 ? `另外 ${unnamed} 項也請一起看，連結裡都有` : ''].filter(Boolean).join('，')
    return toCaseClient(caseData, [
      `之前傳給您的選材還有 ${count} 項等您確認，不知道您看過了嗎？${dated.length < count ? '其中這幾項' : ''}要先訂貨，${late.length > 0 ? '麻煩您先選' : '麻煩在這天前決定'}：`,
      ...dated.map((decision, index) => `${index + 1}. ${decisionName(decision)}${dayOf(decision)}`),
      ...(alsoWaiting ? [`還有：${alsoWaiting}`] : []),
      '想看實品或調整都歡迎跟我說，沒問題的話可以點連結選好確認，謝謝！',
      link,
    ].join('\n'), 'waiting')
  }
  return toCaseClient(caseData, `之前傳給您的選材還有 ${count} 項等您確認，不知道您看過了嗎？材料要提早訂貨，麻煩您有空時先選；想看實品或調整都歡迎跟我說，沒問題的話可以點連結選好確認，謝謝！\n${link}`, 'waiting')
}

export function acceptanceReminderMessage(caseData: MessageCase, fixedCount: number, link: string): string {
  const fixed = fixedCount > 0 ? `驗收時提到的 ${fixedCount} 項缺失都已經改善完成` : '已經完工，驗收連結之前傳給您了'
  return toCaseClient(caseData, `「${caseData.name}」${fixed}，不知道您看過了嗎？方便的話可以到現場看看，沒問題的話麻煩在連結上簽認驗收；還有想調整的地方也歡迎跟我說，謝謝！\n${link}`, 'waiting')
}

export function settlementReminderMessage(caseData: MessageCase, dueNow: number, link: string): string {
  const due = dueNow > 0 ? `（本次尾款 ${formatMoney(dueNow)}）` : ''
  return toCaseClient(caseData, `之前傳給您「${caseData.name}」的完工結算單${due}，不知道您看過了嗎？明細有任何疑問都歡迎跟我說；核對無誤的話麻煩在連結上簽名確認，謝謝！\n${link}`, dueNow > 0 ? 'paymentReminder' : 'waiting')
}

export function drawingApprovalReminderMessage(caseData: MessageCase, label: string, link: string): string {
  return toCaseClient(caseData, `之前傳給您的「${label}」，不知道您看過了嗎？有想調整的地方都歡迎跟我說；確認沒問題的話麻煩在連結上簽名，之後施工就照這一版進行，謝謝！\n${link}`, 'waiting')
}

export function proposalReminderMessage(caseData: MessageCase, label: string, link: string): string {
  return toCaseClient(caseData, `之前傳給您的設計提案「${label}」，不知道您看過了嗎？風格定下來就能開始抓報價，照片可以直接標喜歡或不要；還在考慮或想看別的方向都歡迎跟我說，謝謝！\n${link}`, 'waiting')
}

type ReminderAgreement = ReminderQuote & { total: number }

export function designAgreementReminderMessage(caseData: MessageCase, { total, validUntil, expired }: ReminderAgreement, link: string): string {
  if (expired) {
    return toCaseClient(caseData, `之前傳給您的設計委託單（設計費共 ${formatMoney(total)}）有效到 ${formatDay(validUntil)}，已經過期了。想請問您還有在考慮嗎？內容沒問題的話我可以幫您延長期限，想調整服務內容或付款方式也歡迎跟我說，謝謝！`, 'waiting')
  }
  const deadline = validUntil ? `，有效到 ${formatDay(validUntil)}` : ''
  return toCaseClient(caseData, `之前傳給您的設計委託單（設計費共 ${formatMoney(total)}${deadline}），不知道您看過了嗎？服務內容或付款方式想調整都歡迎跟我說；沒問題的話麻煩在連結上簽名，簽好就開始設計，謝謝！\n${link}`, 'waiting')
}

export function sizesReminderMessage(caseData: MessageCase, count: number, link: string): string {
  return toCaseClient(caseData, `「${caseData.name}」還有 ${count} 項家電家具的尺寸等您填，櫃子和插座要照尺寸做，填好才能定下來。不確定的可以先空著，或拍標籤給我看，謝謝！\n${link}`, 'waiting')
}

export function needsReminderMessage(caseData: MessageCase, link: string): string {
  return toCaseClient(caseData, `之前傳給您的需求清單，不知道您看過了嗎？設計和報價會照這份清單逐項核對，有漏掉的可以直接在連結上補充；沒問題的話麻煩按確認，謝謝！\n${link}`, 'waiting')
}
