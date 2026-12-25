import type { ShiftedCrewVisit } from '../api/types.ts'
import { crewNewsMessage } from './crewChanges.ts'
import { crewDateChangeMessage, datesMovedText } from './crewDateChange.ts'
import { crewGreeting } from './greeting.ts'
import { shareUrl } from './share.ts'

export function crewShiftMessage(visits: ShiftedCrewVisit[]): string {
  const [first] = visits
  if (visits.length === 1) {
    const assignment = { nextTrade: null, ...first }
    const link = shareUrl(first.shareToken)
    return first.dateChange ? crewNewsMessage({ assignment, before: first.dateChange }, link) : crewDateChangeMessage(assignment, undefined, link)
  }
  const toldBefore = visits.some(({ dateChange }) => dateChange)
  return [
    `${crewGreeting(first.crewName, '師傅您好')}，「${first.caseName}」的進場日期${toldBefore ? '改了，麻煩分別按連結重新確認' : '，麻煩分別按連結確認'}：`,
    ...visits.map((visit) => `・${visit.trade}${datesMovedText(visit, visit.dateChange)}：${shareUrl(visit.shareToken)}`),
    '有問題再跟我說，謝謝！',
  ].join('\n')
}
