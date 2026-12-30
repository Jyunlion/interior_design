import type { NeighborNotice, NeighborNoticeNoise, NeighborNoticeWords, NoisyTrade } from '../api/types.ts'
import { formatDay, formatDayRange } from './dateText.ts'
import { workTimes, workTimesLine } from './workTimes.ts'

export type NoticeText = { [K in keyof NeighborNoticeWords]: string }

export type NoisyLine = { trade: string; ranges: NoisyTrade['ranges'] }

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

export function loudDays({ on, days, workDays }: NoisyTrade): number {
  if (!on) {
    return 0
  }
  return days > 0 && days < workDays ? days : workDays
}

export function loudChoice({ key, workDays }: NoisyTrade, loud: number): NeighborNoticeNoise {
  return { trade: key, on: loud > 0, days: loud === workDays ? 0 : loud }
}

export function loudText(noisy: NoisyTrade): string {
  const loud = loudDays(noisy)
  if (loud === 0) {
    return '不會吵'
  }
  return loud === noisy.workDays ? `${loud} 天都吵` : `前 ${loud} 天會吵`
}

function withYear(from: string, to: string): string {
  const [first, last] = [from.slice(0, 4), to.slice(0, 4)]
  return first === last ? `${first}/${formatDayRange(from, to)}` : `${first}/${formatDay(from)}～${last}/${formatDay(to)}`
}

export function noticeMessage(notice: NeighborNotice, { place, contactName, contactPhone }: NoticeText): string {
  const times = workTimes(notice.workCalendar, notice.workHours)
  const noisy = noisyLines(notice.noise)
  return [
    `【施工公告】${place}`,
    `施工期間：${withYear(notice.from, notice.to)}`,
    `施工時間：${workTimesLine(times)}${times.closed ? `（${times.closed}不施工）` : ''}`,
    ...(noisy.length > 0 ? ['', '聲音比較大的日子（大約）：', ...noisy.map(({ trade, ranges }) => `・${ranges.map(({ from, to }) => formatDayRange(from, to)).join('、')} ${trade}`)] : []),
    '',
    `有事請找：${[contactName, contactPhone].filter(Boolean).join(' ')}`,
    '施工期間造成不便，請多包涵。日期可能會依現場調整。',
  ].join('\n')
}
