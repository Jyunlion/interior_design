import type { Case, CoverHold, ShareStopNotice, StopNotice, StopNoticeBilling, StopNoticeCrew, StopNoticeInput, StopNoticeResumeCase, StopNoticeResumeCrew } from '../api/types.ts'
import { clientGreeting } from './clientMessages.ts'
import { coverHoldLine } from './coverHolds.ts'
import { formatMoney } from './format.ts'
import { crewGreeting } from './greeting.ts'
import { formatDay, formatDayRange, workCalendarLines } from './schedule.ts'
import { daysBetween } from './todos.ts'

export const defaultStopNoticeTitle = '春節停工公告'
export const defaultStopNoticeMessage = '停工期間工地不施工、也不收貨，有急事請直接 LINE 我。祝新年快樂！'
export const maxStopNoticeDays = 62

export type StopNoticeDraft = { title: string; startsOn: string; endsOn: string; message: string; caseIds: number[] }

export type StopNoticeField = 'title' | 'startsOn' | 'endsOn' | 'message' | 'caseIds'

export function activeNoticeCases<T extends Pick<Case, 'archivedAt' | 'acceptedAt'>>(cases: T[]): T[] {
  return cases.filter((c) => !c.archivedAt && !c.acceptedAt)
}

export function newStopNoticeDraft(caseIds: number[]): StopNoticeDraft {
  return { title: defaultStopNoticeTitle, startsOn: '', endsOn: '', message: defaultStopNoticeMessage, caseIds }
}

export function stopNoticeDraft(notice: StopNotice): StopNoticeDraft {
  return { title: notice.title, startsOn: notice.startsOn, endsOn: notice.endsOn, message: notice.message, caseIds: notice.cases.map((c) => c.caseId) }
}

export function parseStopNotice(draft: StopNoticeDraft): { input: StopNoticeInput } | { field: StopNoticeField; error: string } {
  if (draft.title.trim().length > 30) {
    return { field: 'title', error: '標題最多 30 字' }
  }
  if (!draft.startsOn) {
    return { field: 'startsOn', error: '請填停工開始日' }
  }
  if (!draft.endsOn) {
    return { field: 'endsOn', error: '請填停工結束日' }
  }
  if (draft.endsOn < draft.startsOn) {
    return { field: 'endsOn', error: '結束日不能早於開始日' }
  }
  if (daysBetween(draft.startsOn, draft.endsOn) >= maxStopNoticeDays) {
    return { field: 'endsOn', error: `一則公告最多 ${maxStopNoticeDays} 天` }
  }
  if (draft.message.trim().length > 500) {
    return { field: 'message', error: '公告內容最多 500 字' }
  }
  if (draft.caseIds.length === 0) {
    return { field: 'caseIds', error: '至少勾一個案件' }
  }
  return { input: { title: draft.title.trim(), startsOn: draft.startsOn, endsOn: draft.endsOn, message: draft.message.trim(), caseIds: draft.caseIds } }
}

export type NoticeStatus = { text: string; badge: 'warning' | 'sent' | 'confirmed'; onLinks: boolean }

export function noticeStatus(notice: Pick<StopNotice, 'startsOn' | 'endsOn'>, today: string): NoticeStatus {
  if (notice.endsOn < today) {
    return { text: '已結束', badge: 'confirmed', onLinks: false }
  }
  if (notice.startsOn <= today) {
    return { text: '停工中', badge: 'warning', onLinks: true }
  }
  const days = daysBetween(today, notice.startsOn)
  return { text: `${days} 天後開始`, badge: 'sent', onLinks: days <= 14 }
}

function noticeLead(notice: Pick<StopNotice, 'title' | 'startsOn' | 'endsOn'>): string {
  return `${notice.title}：${formatDayRange(notice.startsOn, notice.endsOn)}停工`
}

function withMessage(head: string, message: string): string {
  return message.trim() ? `${head}\n${message.trim()}` : head
}

export function preBreakBillingLine(billing: Pick<StopNoticeBilling, 'ordinal' | 'amount'>[]): string {
  return billing.length === 0 ? '' : `停工前請款：${billing.map((b) => `第 ${b.ordinal} 期 ${formatMoney(b.amount)}`).join('、')}`
}

export function preBreakBillingTotal(billing: Pick<StopNoticeBilling, 'amount'>[]): number {
  return billing.reduce((sum, b) => sum + b.amount, 0)
}

export function preBreakReadyText(billing: Pick<StopNoticeBilling, 'readyNow' | 'readyOn' | 'triggerKind' | 'trade'>): string {
  if (billing.readyNow) {
    return '現在就可以請款'
  }
  const [, month, day] = billing.readyOn.split('-').map(Number)
  const event = billing.triggerKind === 'trade_start' ? '進場' : '完工'
  return `預計 ${month}/${day}「${billing.trade ?? ''}」${event}後可請`
}

export function clientStopNoticeMessage(
  notice: Pick<StopNotice, 'title' | 'startsOn' | 'endsOn' | 'message'>,
  caseData: Pick<Case, 'name' | 'clientName'>,
  billing: Pick<StopNoticeBilling, 'ordinal' | 'amount'>[] = [],
): string {
  const billingLine = preBreakBillingLine(billing)
  const body = withMessage(`${clientGreeting(caseData)}，「${caseData.name}」${noticeLead(notice)}。`, notice.message)
  return `${billingLine ? `${body}\n${billingLine}` : body}\n施工進度隨時看這裡：`
}

export function crewStopNoticeMessage(notice: Pick<StopNotice, 'title' | 'startsOn' | 'endsOn' | 'message'>, caseName: string, crew: Pick<StopNoticeCrew, 'crewName'>): string {
  return `${withMessage(`${crewGreeting(crew.crewName)}，「${caseName}」${noticeLead(notice)}，這段期間請不要進場。`, notice.message)}\n進場資訊看這裡：`
}

export function stopNoticeForwardText(notice: ShareStopNotice, caseName: string): string {
  const where = notice.caseNames?.length ? notice.caseNames.join('、') : caseName
  return withMessage(`${notice.title}：「${where}」${formatDayRange(notice.startsOn, notice.endsOn)}停工。`, notice.message)
}

export function unsentCases(notice: Pick<StopNotice, 'cases'>): StopNotice['cases'] {
  return notice.cases.filter((linked) => !linked.clientSentAt || linked.crews.some((crew) => !crew.sentAt))
}

export const preBreakReminderDays = 30

export function upcomingBillingNotices<T extends Pick<StopNotice, 'startsOn'>>(notices: T[], today: string): T[] {
  return notices
    .filter((notice) => notice.startsOn > today && daysBetween(today, notice.startsOn) <= preBreakReminderDays)
    .sort((a, b) => a.startsOn.localeCompare(b.startsOn))
}

function resumeDay(isoDate: string): string {
  return formatDay(isoDate).replace('（', '（週')
}

function resumeWord(notice: Pick<StopNotice, 'title'>): string {
  return /春節|過年|新年/.test(notice.title) ? '年後復工' : '復工'
}

export function resumeBannerText(notice: Pick<StopNotice, 'title'>, resumesOn: string): string {
  return `${resumeWord(notice)}：${resumeDay(resumesOn)}起進場`
}

export function resumeCrewMessage(notice: Pick<StopNotice, 'title'>, entry: Pick<StopNoticeResumeCase, 'name' | 'address' | 'workHours'>, crew: Pick<StopNoticeResumeCrew, 'crewName' | 'entersOn'>, holds: CoverHold[] = []): string {
  const lines = [`${crewGreeting(crew.crewName, '師傅您好')}，「${entry.name}」${resumeWord(notice)}：${resumeDay(crew.entersOn)}起進場。`]
  if (entry.address) {
    lines.push(`地址：${entry.address}`)
  }
  lines.push(...workCalendarLines({ workHours: entry.workHours, offDays: [] }, ''))
  const holdLine = coverHoldLine(holds)
  if (holdLine) {
    lines.push(holdLine)
  }
  lines.push('請按連結確認進場：')
  return lines.join('\n')
}

export function resumeClientMessage(entry: Pick<StopNoticeResumeCase, 'name' | 'clientName' | 'resumesOn' | 'crews'>): string {
  const head = `${clientGreeting(entry)}，「${entry.name}」${resumeDay(entry.resumesOn)}起復工`
  const plan =
    entry.crews.length === 0
      ? '，第一週還沒安排師傅進場，排好再跟您說。'
      : `，第一週安排：\n${entry.crews.map((crew) => `・${formatDay(crew.entersOn)} ${crew.trade}`).join('\n')}`
  return `${head}${plan}\n施工進度隨時看這裡：`
}

export function unconfirmedResumeCrews(notice: Pick<StopNotice, 'resume'>): { entry: StopNoticeResumeCase; crew: StopNoticeResumeCrew }[] {
  return (notice.resume?.cases ?? []).flatMap((entry) => entry.crews.filter((crew) => !crew.confirmedAt).map((crew) => ({ entry, crew })))
}
