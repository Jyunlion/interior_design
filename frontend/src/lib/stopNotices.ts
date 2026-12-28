import type { Case, CoverHold, StopNotice, StopNoticeBilling, StopNoticeCrew, StopNoticeInput, StopNoticeResumeCase, StopNoticeResumeCrew } from '../api/types.ts'
import { coverHoldLine } from './coverHolds.ts'
import { monthDay, formatDay, formatDayRange } from './dateText.ts'
import { formatMoney } from './format.ts'
import { toCrew, toCaseClient } from './myWords.ts'
import { workCalendarLines } from './schedule.ts'
import { daysBetween } from './todos.ts'
import { withMessage, resumeWord, resumeDay } from './stopNoticeOnLinks.ts'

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

function noticeLead(notice: Pick<StopNotice, 'title' | 'startsOn' | 'endsOn'>): string {
  return `${notice.title}：${formatDayRange(notice.startsOn, notice.endsOn)}停工`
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
  const event = billing.triggerKind === 'trade_start' ? '進場' : '完工'
  return `預計 ${monthDay(billing.readyOn)}「${billing.trade ?? ''}」${event}後可請`
}

export function clientStopNoticeMessage(
  notice: Pick<StopNotice, 'title' | 'startsOn' | 'endsOn' | 'message'>,
  caseData: Pick<Case, 'name' | 'clientName'>,
  billing: Pick<StopNoticeBilling, 'ordinal' | 'amount'>[] = [],
): string {
  const billingLine = preBreakBillingLine(billing)
  const body = withMessage(`「${caseData.name}」${noticeLead(notice)}。`, notice.message)
  return toCaseClient(caseData, `${billingLine ? `${body}\n${billingLine}` : body}\n施工進度隨時看這裡：`)
}

export function crewStopNoticeMessage(notice: Pick<StopNotice, 'title' | 'startsOn' | 'endsOn' | 'message'>, caseName: string, crew: Pick<StopNoticeCrew, 'crewName'>): string {
  return toCrew(crew.crewName, `${withMessage(`「${caseName}」${noticeLead(notice)}，這段期間請不要進場。`, notice.message)}\n進場資訊看這裡：`, undefined, '')
}

export const preBreakReminderDays = 30

export function upcomingBillingNotices<T extends Pick<StopNotice, 'startsOn'>>(notices: T[], today: string): T[] {
  return notices
    .filter((notice) => notice.startsOn > today && daysBetween(today, notice.startsOn) <= preBreakReminderDays)
    .sort((a, b) => a.startsOn.localeCompare(b.startsOn))
}

export function resumeCrewMessage(notice: Pick<StopNotice, 'title'>, entry: Pick<StopNoticeResumeCase, 'name' | 'address' | 'workHours'>, crew: Pick<StopNoticeResumeCrew, 'crewName' | 'entersOn'>, holds: CoverHold[] = []): string {
  const lines = [`「${entry.name}」${resumeWord(notice)}：${resumeDay(crew.entersOn)}起進場。`]
  if (entry.address) {
    lines.push(`地址：${entry.address}`)
  }
  lines.push(...workCalendarLines({ workHours: entry.workHours, offDays: [] }, ''))
  const holdLine = coverHoldLine(holds)
  if (holdLine) {
    lines.push(holdLine)
  }
  lines.push('請按連結確認進場：')
  return toCrew(crew.crewName, lines.join('\n'), 'visit')
}

export function resumeClientMessage(entry: Pick<StopNoticeResumeCase, 'name' | 'clientName' | 'resumesOn' | 'crews'>): string {
  const head = `「${entry.name}」${resumeDay(entry.resumesOn)}起復工`
  const plan =
    entry.crews.length === 0
      ? '，第一週還沒安排師傅進場，排好再跟您說。'
      : `，第一週安排：\n${entry.crews.map((crew) => `・${formatDay(crew.entersOn)} ${crew.trade}`).join('\n')}`
  return toCaseClient(entry, `${head}${plan}\n施工進度隨時看這裡：`)
}
