import type { StopNotice, StopNoticeResumeCase, StopNoticeResumeCrew } from '../api/types.ts'
import { daysBetween } from './todos.ts'

export type NoticeStatus = { text: string; badge: 'warning' | 'sent' | 'confirmed'; onLinks: boolean }

export function noticeStatus(notice: Pick<StopNotice, 'startsOn' | 'endsOn'>, today: string, ongoing = '停工中'): NoticeStatus {
  if (notice.endsOn < today) {
    return { text: '已結束', badge: 'confirmed', onLinks: false }
  }
  if (notice.startsOn <= today) {
    return { text: ongoing, badge: 'warning', onLinks: true }
  }
  const days = daysBetween(today, notice.startsOn)
  return { text: `${days} 天後開始`, badge: 'sent', onLinks: days <= 14 }
}

export function unsentCases(notice: Pick<StopNotice, 'cases'>): StopNotice['cases'] {
  return notice.cases.filter((linked) => !linked.clientSentAt || linked.crews.some((crew) => !crew.sentAt))
}

export function unconfirmedResumeCrews(notice: Pick<StopNotice, 'resume'>): { entry: StopNoticeResumeCase; crew: StopNoticeResumeCrew }[] {
  return (notice.resume?.cases ?? []).flatMap((entry) => entry.crews.filter((crew) => !crew.confirmedAt).map((crew) => ({ entry, crew })))
}
