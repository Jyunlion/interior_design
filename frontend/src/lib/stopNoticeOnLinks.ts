import type { ShareStopNotice, StopNotice } from '../api/types.ts'
import { formatDay, formatDayRange } from './dateText.ts'

export function withMessage(head: string, message: string): string {
  return message.trim() ? `${head}\n${message.trim()}` : head
}

export function stopNoticeForwardText(notice: ShareStopNotice, caseName: string): string {
  const where = notice.caseNames?.length ? notice.caseNames.join('、') : caseName
  return withMessage(`${notice.title}：「${where}」${formatDayRange(notice.startsOn, notice.endsOn)}停工。`, notice.message)
}

export function resumeDay(isoDate: string): string {
  return formatDay(isoDate).replace('（', '（週')
}

export function resumeWord(notice: Pick<StopNotice, 'title'>): string {
  return /春節|過年|新年/.test(notice.title) ? '年後復工' : '復工'
}

export function resumeBannerText(notice: Pick<StopNotice, 'title'>, resumesOn: string): string {
  return `${resumeWord(notice)}：${resumeDay(resumesOn)}起進場`
}
