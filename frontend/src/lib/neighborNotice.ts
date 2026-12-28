import type { NeighborNotice, NeighborNoticeWords, NoisyTrade } from '../api/types.ts'
import { formatDay, formatDayRange } from './dateText.ts'
import { closedDays, openDays } from './siteWall.ts'

export type NoticeText = { [K in keyof NeighborNoticeWords]: string }

export type NoisyLine = { trade: string; ranges: NoisyTrade['ranges'] }

export const usualDays = [1, 2, 3, 5, 7, 10]

export function noticeText({ place, contactName, contactPhone }: NeighborNotice): NoticeText {
  return { place, contactName, contactPhone }
}

export function tidied(text: NoticeText): NoticeText {
  const tidy = (words: string) => words.trim().split(/\s+/).join(' ')
  return { place: tidy(text.place), contactName: tidy(text.contactName), contactPhone: tidy(text.contactPhone) }
}

export function noisyLines(noise: NoisyTrade[]): NoisyLine[] {
  return noise
    .filter(({ on, ranges }) => on && ranges.length > 0)
    .map(({ trade, ranges }) => ({ trade, ranges }))
    .sort((a, b) => a.ranges[0].from.localeCompare(b.ranges[0].from))
}

export function dayChoices({ workDays, days }: NoisyTrade): number[] {
  return [...new Set([...usualDays, days])].filter((count) => count > 0 && count < workDays).sort((a, b) => a - b)
}

function withYear(from: string, to: string): string {
  const [first, last] = [from.slice(0, 4), to.slice(0, 4)]
  return first === last ? `${first}/${formatDayRange(from, to)}` : `${first}/${formatDay(from)}～${last}/${formatDay(to)}`
}

export function noticeMessage(notice: NeighborNotice, { place, contactName, contactPhone }: NoticeText): string {
  const closed = closedDays(notice.workCalendar)
  const noisy = noisyLines(notice.noise)
  return [
    `【施工公告】${place}`,
    `施工期間：${withYear(notice.from, notice.to)}`,
    `施工時間：${[openDays(notice.workCalendar), notice.workHours].filter(Boolean).join(' ')}${closed ? `（${closed}不施工）` : ''}`,
    ...(noisy.length > 0 ? ['', '聲音比較大的日子（大約）：', ...noisy.map(({ trade, ranges }) => `・${ranges.map(({ from, to }) => formatDayRange(from, to)).join('、')} ${trade}`)] : []),
    '',
    `有事請找：${[contactName, contactPhone].filter(Boolean).join(' ')}`,
    '施工期間造成不便，請多包涵。日期可能會依現場調整。',
  ].join('\n')
}
