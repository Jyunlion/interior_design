import type { CrewWeek, CrewWeekPerson, CrewWeekVisit } from '../api/types.ts'
import { coverHoldLine } from './coverHolds.ts'
import { datesMovedText, shortRange } from './crewDateChange.ts'
import { needsSending } from './crewWeek.ts'
import { taipeiDay, addDays, formatDayRange } from './dateText.ts'
import { formatNearDateTime } from './format.ts'
import { toCrew } from './myWords.ts'
import { workCalendarLines } from './schedule.ts'
import { shareUrl } from './share.ts'
import { tradeHeading } from './tradeGroups.ts'

function visitHeading(visit: CrewWeekVisit): string {
  const site = `「${visit.caseName}」${tradeHeading(visit.trade)}`
  if (visit.state === 'changed' && visit.before) {
    return `${site}${datesMovedText(visit, visit.before)}`
  }
  return `${site} ${formatDayRange(visit.startsOn, visit.endsOn)}${visit.state === 'confirmed' ? (visit.byPhone ? '（電話講好的）' : '（您已確認）') : ''}`
}

function askingLines({ scheduleToken, visits }: CrewWeekPerson): string[] {
  const asks = visits.some(({ state }) => state !== 'confirmed' && state !== 'working')
  if (scheduleToken) {
    return [`${asks ? '麻煩打開連結按確認' : '行程都在連結裡'}：${shareUrl(scheduleToken)}`]
  }
  return visits.length === 1 ? [`${asks ? '麻煩打開連結按確認' : '詳情請看連結'}：${shareUrl(visits[0].shareToken)}`] : []
}

export function crewWeekMessage(person: CrewWeekPerson, week: Pick<CrewWeek, 'from' | 'to'>, today: string): string {
  const { visits } = person
  const changed = visits.some(({ state }) => state === 'changed')
  const linkEach = !person.scheduleToken && visits.length > 1
  const lines = [
    changed ? '進場日期有改，麻煩再看一次：' : `這是您 ${shortRange({ startsOn: week.from, endsOn: week.to })} 的進場行程：`,
    ...visits.flatMap((visit, index) => [
      `${visits.length > 1 ? `${index + 1}. ` : ''}${visitHeading(visit)}`,
      ...(visit.caseAddress ? [`地址：${visit.caseAddress}`] : []),
      ...workCalendarLines(visit, today),
      ...(visit.coverHolds?.length ? [coverHoldLine(visit.coverHolds)] : []),
      ...(linkEach ? [`確認進場：${shareUrl(visit.shareToken)}`] : []),
    ]),
    ...askingLines(person),
    '有排不過來的再跟我說，謝謝！',
  ]
  return toCrew(person.name, lines.join('\n'), changed ? 'visitChange' : 'visit')
}

export function visitNote({ state, before, byPhone }: Pick<CrewWeekVisit, 'state' | 'before' | 'byPhone'>): string {
  switch (state) {
    case 'changed':
      return before ? `原本 ${shortRange(before)}` : ''
    case 'reschedule':
      return '師傅想改期'
    case 'sent':
      return '已傳'
    case 'working':
      return '已進場'
    case 'confirmed':
      return byPhone ? '電話確認' : '已確認'
    default:
      return ''
  }
}

export function personStatus({ state, sentAt, visits }: CrewWeekPerson): string {
  const when = sentAt ? `${formatNearDateTime(sentAt)} 已傳` : ''
  if (state === 'sent') {
    const seen = visits.filter((visit) => visit.state === 'sent').every(({ seenAt }) => seenAt !== null)
    return `${when}，${seen ? '師傅看過，還沒確認' : '還沒確認'}`
  }
  if (state === 'working') {
    return visits.some((visit) => visit.state === 'confirmed') ? '已進場、已確認' : '已進場'
  }
  return state === 'confirmed' ? (visits.every(({ byPhone }) => byPhone) ? '✓ 電話確認' : '✓ 師傅已確認') : when
}

export function afterSending(person: CrewWeekPerson, sentAt: string): CrewWeekPerson {
  const visits = person.visits.map((visit) => ({ ...visit, state: needsSending(visit) ? ('sent' as const) : visit.state, sentAt }))
  return { ...person, visits, state: needsSending(person) ? 'sent' : person.state, sentAt }
}

export function weekPlanCovers({ sentAt, confirmedAt }: { sentAt?: string | null; confirmedAt: string | null }, today: string): boolean {
  if (!sentAt) {
    return false
  }
  const sentOn = taipeiDay(sentAt)
  return sentOn === today || (confirmedAt !== null && sentOn > addDays(today, -7))
}
