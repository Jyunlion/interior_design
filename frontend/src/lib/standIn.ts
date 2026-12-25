import type { CrewAssignment, CrewBookVisit, CrewDates, CrewLastPay, StandIn, StandInCandidate, VisitAsk, VisitReply } from '../api/types.ts'
import { formatMoney, formatNearDateTime } from './format.ts'
import { crewGreeting } from './greeting.ts'
import { tradeHeading } from './items.ts'
import { formatDayRange } from './schedule.ts'
import { shareUrl } from './share.ts'

export const asksAtOnce = 20

type Visit = Pick<CrewAssignment, 'trade' | 'startsOn' | 'endsOn' | 'caseName'>

const daysOf = ({ startsOn, endsOn }: CrewDates) => formatDayRange(startsOn, endsOn)

export function visitQuestion(name: string, visit: Visit, district: string, token: string): string {
  return [
    `${crewGreeting(name, '師傅您好')}，想請問${tradeHeading(visit.trade)}這次您能不能來？`,
    `日期：${daysOf(visit)}`,
    ...(district ? [`地點：${district}`] : []),
    `點連結按一下就能回覆：${shareUrl(token)}`,
    '謝謝！',
  ].join('\n')
}

export function alreadyFoundMessage(name: string, visit: Pick<Visit, 'trade'>, dates: CrewDates): string {
  return `${crewGreeting(name, '師傅您好')}，上次問您${tradeHeading(visit.trade)} ${daysOf(dates)}能不能來，這次已經找到人了，謝謝您！`
}

export function notThisTimeMessage(name: string, visit: Visit, dates: CrewDates): string {
  return `${crewGreeting(name, '師傅您好')}，「${visit.caseName}」${tradeHeading(visit.trade)} ${daysOf(dates)}這次不用過來了，我已經另外安排，謝謝您！`
}

export function replyText({ answer, answerStartsOn, answerEndsOn }: VisitReply): string {
  switch (answer) {
    case 'yes':
      return '可以來'
    case 'no':
      return '不能來'
    case 'other_dates':
      return `可以，要改到 ${formatDayRange(answerStartsOn, answerEndsOn)}`
    default:
      return ''
  }
}

export function askStatus(ask: VisitAsk | undefined): string {
  if (!ask) {
    return ''
  }
  if (ask.answeredAt) {
    return `${formatNearDateTime(ask.answeredAt)} 回覆`
  }
  return ask.sentAt ? `${formatNearDateTime(ask.sentAt)} 問過，${ask.openedAt ? '看過，還沒回' : '還沒回'}` : ''
}

export function busyText(busy: CrewBookVisit[]): string {
  if (busy.length === 0) {
    return '這幾天沒排'
  }
  const [first] = busy
  return `${daysOf(first)}在${first.caseName}${busy.length > 1 ? `，還有 ${busy.length - 1} 處` : ''}`
}

export function lastPayText({ amount, perDay, caseName }: CrewLastPay): string {
  return `上次工錢${perDay ? '一天' : ''} ${formatMoney(amount)}（${caseName}）`
}

export type StandInGroups = Record<'can' | 'waiting' | 'cannot' | 'otherTrades', StandInCandidate[]>

export function standInGroups(candidates: StandInCandidate[]): StandInGroups {
  const groups: StandInGroups = { can: [], waiting: [], cannot: [], otherTrades: [] }
  for (const candidate of candidates) {
    const answer = candidate.ask?.answer
    if (answer === 'yes' || answer === 'other_dates') {
      groups.can.push(candidate)
    } else if (answer === 'no') {
      groups.cannot.push(candidate)
    } else if (candidate.sameTrade || candidate.ask?.sentAt) {
      groups.waiting.push(candidate)
    } else {
      groups.otherTrades.push(candidate)
    }
  }
  groups.can.sort((a, b) => Number(b.ask?.answer === 'yes') - Number(a.ask?.answer === 'yes'))
  return groups
}

export function stillNeeded({ visit, blocked }: Pick<StandIn, 'visit' | 'blocked'>, today: string): boolean {
  return !blocked && !visit.doneAt && !visit.calledOffAt && visit.endsOn >= today
}

export function toAskFirst(candidates: StandInCandidate[]): number[] {
  return candidates
    .filter(({ sameTrade }) => sameTrade)
    .slice(0, asksAtOnce)
    .filter(({ ask }) => !ask)
    .map(({ contactId }) => contactId)
}

export function newestAnswer(candidates: StandInCandidate[]): string {
  const times = candidates.flatMap(({ ask }) => (ask?.answeredAt ? [ask.answeredAt] : []))
  return times.sort((a, b) => Date.parse(b) - Date.parse(a))[0] ?? ''
}
