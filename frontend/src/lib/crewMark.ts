import type { CaseCrewAssignment, CrewReadiness } from '../api/types.ts'

export type CrewMark = { tone: 'late' | 'news' | 'ask' | 'wait' | 'ok'; text: string }

export function crewMark(crew: Pick<CaseCrewAssignment, 'endsOn' | 'confirmedAt' | 'confirmedByPhone'>, today: string, unseen: string, waits?: CrewReadiness): CrewMark | null {
  const asked = waits?.gaps.find((gap) => gap.kind === 'crew')
  if (crew.endsOn < today) {
    return { tone: 'late', text: '沒回報完工' }
  }
  if (asked && !asked.sent) {
    return { tone: 'ask', text: '還沒請' }
  }
  if (unseen) {
    return { tone: 'news', text: '沒看改動' }
  }
  if (asked) {
    return { tone: 'wait', text: '等確認' }
  }
  return crew.confirmedAt ? { tone: 'ok', text: crew.confirmedByPhone ? '電話確認' : '已確認' } : null
}
