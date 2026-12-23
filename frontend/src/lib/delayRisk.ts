import type { CaseSummary, CrewAssignment, DelayRisk } from '../api/types.ts'
import { crewGreeting } from './greeting.ts'
import { formatDay } from './schedule.ts'

export const delayRiskAnchor = 'delay-risk'

export function delayRiskCount(summary: CaseSummary): number {
  return summary.delayRisks?.length ? 1 : 0
}

function who(risk: DelayRisk): string {
  return risk.crewName ? `${risk.trade}・${risk.crewName}` : (risk.trade ?? '')
}

export function delayRiskText(risk: DelayRisk): string {
  switch (risk.kind) {
    case 'finishSoon': {
      const left = risk.workdaysLeft ? `剩 ${risk.workdaysLeft} 個工作天` : '已到或已過完工日'
      return `完工日 ${formatDay(risk.finishOn ?? '')} ${left}，還有 ${risk.unfinished ?? 0} 組工班沒完工`
    }
    case 'afterFinish':
      return `${who(risk)} 排到 ${formatDay(risk.endsOn ?? '')}，晚於完工日 ${formatDay(risk.finishOn ?? '')}`
    case 'unreported':
      return `${who(risk)} ${formatDay(risk.endsOn ?? '')} 該完工，還沒回報`
  }
}

export function delayRiskSummary(risks: DelayRisk[]): string {
  if (risks.length === 0) {
    return ''
  }
  const first = delayRiskText(risks[0])
  return risks.length > 1 ? `${first}（共 ${risks.length} 項）` : first
}

export function delayRiskDay(risks: DelayRisk[]): string | undefined {
  return risks
    .map((risk) => (risk.kind === 'unreported' ? risk.endsOn : risk.finishOn) ?? '')
    .filter(Boolean)
    .sort()[0]
}

export function crewDoneReminder(caseName: string, risk: DelayRisk, link: string): string {
  const greeting = crewGreeting(risk.crewName ?? '', '師傅您好')
  return `${greeting}，「${caseName}」${risk.trade}原定 ${formatDay(risk.endsOn ?? '')} 完工，做完了麻煩按連結回報完工；如果還要幾天，也請在連結裡申請改日期，我好跟業主說明：${link}\n謝謝！`
}

export function latestCrewEnd(assignments: Pick<CrewAssignment, 'endsOn' | 'doneAt'>[]): string {
  return assignments
    .filter((assignment) => !assignment.doneAt)
    .reduce((latest, assignment) => (assignment.endsOn > latest ? assignment.endsOn : latest), '')
}

export function suggestedFinishOn(assignments: Pick<CrewAssignment, 'endsOn' | 'doneAt'>[], finishOn: string): string {
  const latest = latestCrewEnd(assignments)
  return latest > finishOn ? latest : ''
}
