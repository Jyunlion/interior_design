import type { CaseSummary } from '../api/types.ts'

export function waitingCrewIssues(summary: Pick<CaseSummary, 'waitingCrewIssues'>): number {
  return summary.waitingCrewIssues ?? 0
}

export function otherOpenCrewIssues(summary: Pick<CaseSummary, 'openCrewIssues' | 'waitingCrewIssues'>): number {
  return (summary.openCrewIssues ?? 0) - (summary.waitingCrewIssues ?? 0)
}

export function materialOrderAlertCount(summary: CaseSummary): number {
  return (summary.materialOrdersOverdue ?? 0) + (summary.materialOrdersLate ?? 0)
}
