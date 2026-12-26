import type { Activity, ActivityKind, Case, CaseSummary } from '../api/types.ts'

export type ActivityGroup = { key: string; caseName: string; activities: Activity[] }

function groupKey(activity: Activity, index: number): string {
  return activity.caseId > 0 ? `case-${activity.caseId}` : `${activity.kind}-${index}`
}

function newestFirst(activities: Activity[]): Activity[] {
  return [...activities].sort((a, b) => b.at.localeCompare(a.at))
}

export function groupActivities(activities: Activity[]): ActivityGroup[] {
  const groups = new Map<string, ActivityGroup>()
  newestFirst(activities).forEach((activity, index) => {
    const key = groupKey(activity, index)
    const group = groups.get(key) ?? { key, caseName: activity.caseName, activities: [] }
    group.activities.push(activity)
    groups.set(key, group)
  })
  return [...groups.values()]
}

type ListedKinds = { kinds: ActivityKind[]; waiting: (summary: CaseSummary) => number | undefined }

const listedAbove: ListedKinds[] = [
  { kinds: ['crew_claim'], waiting: (s) => s.pendingCrewClaims },
  { kinds: ['crew_request'], waiting: (s) => s.openCrewRequests },
  { kinds: ['crew_issue'], waiting: (s) => s.openCrewIssues },
  { kinds: ['crew_done', 'crew_leftover_done', 'crew_rework_done'], waiting: (s) => s.crewDoneToConfirm },
  { kinds: ['visit_answered'], waiting: (s) => s.standInAnswers?.length },
  { kinds: ['client_request'], waiting: (s) => s.openClientRequests },
  { kinds: ['appointment_reschedule'], waiting: (s) => s.appointmentRequests },
  { kinds: ['transfer_reported'], waiting: (s) => s.pendingTransferReports },
  { kinds: ['defect_reported'], waiting: (s) => s.openDefectReports },
  { kinds: ['repair_reported'], waiting: (s) => s.openRepairs },
  { kinds: ['selections_rejected'], waiting: (s) => s.selectionsToRedo },
  { kinds: ['needs_change_asked', 'outlets_change_asked', 'cabinets_change_asked', 'lights_change_asked'], waiting: (s) => s.listsAsked?.length },
  { kinds: ['proposal_change_asked'], waiting: (s) => s.proposalsAsked?.length },
  { kinds: ['change_order_approved', 'change_order_rejected'], waiting: (s) => s.crewResultsToTell?.length },
]

export function withoutListed(activities: Activity[], cases: Pick<Case, 'id' | 'summary'>[], waitingIntakes: number[]): Activity[] {
  const summaries = new Map(cases.map(({ id, summary }) => [id, summary]))
  const hidden = new Map<string, number>()
  return newestFirst(activities).filter((activity) => {
    if (activity.kind === 'intake_submitted') {
      return !waitingIntakes.includes(activity.intakeId ?? 0)
    }
    const summary = summaries.get(activity.caseId)
    const index = listedAbove.findIndex(({ kinds }) => kinds.includes(activity.kind))
    if (!summary || index < 0) {
      return true
    }
    const key = `${activity.caseId}-${index}`
    const already = hidden.get(key) ?? 0
    if (already >= (listedAbove[index].waiting(summary) ?? 0)) {
      return true
    }
    hidden.set(key, already + 1)
    return false
  })
}
