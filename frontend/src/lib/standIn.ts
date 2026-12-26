import type { CrewAssignment, CrewBookVisit, CrewDates, CrewLastPay, CrewReport, StandIn, StandInBefore, StandInCandidate, VisitAsk, VisitReply } from '../api/types.ts'
import { formatMoney, formatNearDateTime } from './format.ts'
import { toCrew } from './myWords.ts'
import { shareUrl } from './share.ts'
import { formatDay, formatDayRange } from './dateText.ts'
import { tradeHeading } from './tradeGroups.ts'

export const asksAtOnce = 20

type Visit = Pick<CrewAssignment, 'trade' | 'startsOn' | 'endsOn' | 'caseName'>

const daysOf = ({ startsOn, endsOn }: CrewDates) => formatDayRange(startsOn, endsOn)

export function visitQuestion(name: string, visit: Visit, district: string, token: string): string {
  return toCrew(name, [
    `想請問${tradeHeading(visit.trade)}這次您能不能來？`,
    `日期：${daysOf(visit)}`,
    ...(district ? [`地點：${district}`] : []),
    `點連結按一下就能回覆：${shareUrl(token)}`,
    '謝謝！',
  ].join('\n'))
}

export function alreadyFoundMessage(name: string, visit: Pick<Visit, 'trade'>, dates: CrewDates): string {
  return toCrew(name, `上次問您${tradeHeading(visit.trade)} ${daysOf(dates)}能不能來，這次已經找到人了，謝謝您！`)
}

export function notThisTimeMessage(name: string, visit: Visit, dates: CrewDates, also = ''): string {
  return toCrew(name, `「${visit.caseName}」${tradeHeading(visit.trade)} ${daysOf(dates)}這次不用過來了，我已經另外安排，謝謝您！${also}`)
}

export function takenOverMessage(name: string, visit: Visit, before: StandInBefore): string {
  const { keeps, claimedPay = 0 } = before
  if (before.covers) {
    return toCrew(name, `「${visit.caseName}」${tradeHeading(visit.trade)} ${daysOf(visit)}我另外找人來做，您${visit.startsOn === visit.endsOn ? '那天' : '那幾天'}不用來，其他天照常，謝謝您！`)
  }
  if (!keeps) {
    return notThisTimeMessage(name, visit, before, claimedPay > 0 ? '之前的請款照常處理。' : '')
  }
  return toCrew(name, `「${visit.caseName}」${tradeHeading(visit.trade)}您做到 ${formatDay(keeps.endsOn)}，後面的我另外安排別人接。已經做的照算，謝謝您！`)
}

const reportNames: Record<CrewReport, string> = { done: '完工', labor: '出工', claim: '請款', request: '叫料', issue: '現場問題' }

export function reportedText(reported: CrewReport[] = []): string {
  return reported.map((report) => reportNames[report]).join('、')
}

export function daysToGive({ visit, days = [] }: Pick<StandIn, 'visit' | 'days'>): string[] {
  return days.length > 0 && visit.startsOn < days[0] ? [visit.startsOn, ...days] : days
}

export function pickedDates({ visit, rest }: Pick<StandIn, 'visit' | 'rest'>): CrewDates {
  return { startsOn: rest?.startsOn ?? visit.startsOn, endsOn: rest?.endsOn ?? visit.endsOn }
}

export function whoWorksText({ visit: { crewName }, rest }: Pick<StandIn, 'visit' | 'rest'>): string {
  if (!rest) {
    return `整段都換人，${crewName}這次不用來。`
  }
  if (rest.covers) {
    return `只換 ${daysOf(rest)}，其他天還是${crewName}來做。`
  }
  return rest.keeps ? `${crewName}做到 ${formatDay(rest.keeps.endsOn)}，後面交給別人。` : `${crewName}這次改成不用再進場，整段交給別人。`
}

export function candidateAnchor(contactId: number): string {
  return `stand-in-${contactId}`
}

export function canCome(reply: Pick<VisitReply, 'answer'> | undefined): boolean {
  return reply?.answer === 'yes' || reply?.answer === 'other_dates'
}

export function elsewhere(busy: CrewBookVisit[], caseId: number): CrewBookVisit[] {
  return busy.filter((visit) => visit.caseId !== caseId)
}

export function clashQuestion(name: string, busy: CrewBookVisit[]): string {
  return `撞期：${name} ${busy.map((visit) => `${daysOf(visit)}也排在${visit.caseName}`).join('、')}。`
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
    return `${formatNearDateTime(ask.answeredAt)} ${ask.byPhone ? '電話說的' : '回覆'}`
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
    if (canCome(candidate.ask)) {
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

export function stillNeeded({ visit, blocked, rest }: Pick<StandIn, 'visit' | 'blocked' | 'rest'>, today: string): boolean {
  return (!blocked || rest !== undefined) && !visit.doneAt && !visit.calledOffAt && visit.endsOn >= today
}

export function notNeededText({ visit, handedTo, reported = [] }: Pick<StandIn, 'visit' | 'handedTo' | 'reported'>, today: string): string {
  if (handedTo) {
    return `剩下的日子已經交給${handedTo.crewName || '別人'}了。`
  }
  if (visit.doneAt || visit.calledOffAt || (visit.endsOn < today && reported.length === 0)) {
    return '這次進場已經結束，不用再找人。'
  }
  return '這次進場的日子都過完了。還要別人接著做，請到排程新增一筆。'
}

export function toAskFirst(candidates: StandInCandidate[]): number[] {
  return candidates
    .filter(({ sameTrade }) => sameTrade)
    .slice(0, asksAtOnce)
    .filter(({ ask }) => !ask?.shareToken)
    .map(({ contactId }) => contactId)
}

export function newestAnswer(candidates: StandInCandidate[]): string {
  const times = candidates.flatMap(({ ask }) => (ask?.answeredAt ? [ask.answeredAt] : []))
  return times.sort((a, b) => Date.parse(b) - Date.parse(a))[0] ?? ''
}
