import type { CrewAssignment } from '../api/types.ts'
import { withoutAmounts } from './clientWords.ts'

export function addCrewReport(summary: string, report: CrewAssignment): string {
  const line = `${report.trade}：${withoutAmounts(report.doneNote).replace(/\s+/g, ' ').trim() || '完工'}`
  if (summary.split('\n').some((existing) => existing === line)) {
    return summary
  }
  const trimmed = summary.trimEnd()
  return trimmed ? `${trimmed}\n${line}` : line
}
