import type { ShiftedCrewVisit } from '../api/types.ts'
import { crewNewsMessage } from './crewChanges.ts'
import { datesMovedText } from './crewDateChange.ts'
import { crewGreeting } from './greeting.ts'
import { shareUrl } from './share.ts'

export function crewShiftMessage(visits: ShiftedCrewVisit[]): string {
  const [first] = visits
  const before = (visit: ShiftedCrewVisit) => visit.dateChange ?? visit.movedFrom
  if (visits.length === 1) {
    return crewNewsMessage({ assignment: { nextTrade: null, ...first }, before: before(first) }, shareUrl(first.shareToken))
  }
  return [
    `${crewGreeting(first.crewName, '師傅您好')}，「${first.caseName}」的進場日期改了，麻煩分別按連結重新確認：`,
    ...visits.map((visit) => `・${visit.trade}${datesMovedText(visit, before(visit))}：${shareUrl(visit.shareToken)}`),
    '有問題再跟我說，謝謝！',
  ].join('\n')
}
