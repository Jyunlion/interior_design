import type { Activity, ActivityKind, Case, CaseSummary } from '../api/types.ts'
import { crewFixesReported } from './crewFixes.ts'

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

function optionsToRedo({ crewReadiness = [] }: CaseSummary): number {
  return new Set(crewReadiness.flatMap(({ gaps }) => gaps).flatMap(({ kind, names }) => (kind === 'selection_options' ? (names ?? []) : []))).size
}

const listedAbove: ListedKinds[] = [
  { kinds: ['crew_claim'], waiting: (s) => s.pendingCrewClaims },
  { kinds: ['crew_request'], waiting: (s) => s.openCrewRequests },
  { kinds: ['crew_issue'], waiting: (s) => s.openCrewIssues },
  { kinds: ['crew_done', 'crew_leftover_done', 'crew_rework_done'], waiting: (s) => (s.crewDoneToConfirm ?? 0) + crewFixesReported(s) },
  { kinds: ['visit_answered'], waiting: (s) => s.standInAnswers?.length },
  { kinds: ['crew_reschedule'], waiting: (s) => s.crewReschedules?.length },
  { kinds: ['client_request'], waiting: (s) => s.openClientRequests },
  { kinds: ['appointment_reschedule'], waiting: (s) => s.appointmentRequests },
  { kinds: ['transfer_reported'], waiting: (s) => s.pendingTransferReports },
  { kinds: ['defect_reported'], waiting: (s) => s.openDefectReports },
  { kinds: ['repair_reported'], waiting: (s) => s.openRepairs },
  { kinds: ['selections_rejected'], waiting: (s) => (s.selectionsToRedo ?? 0) + optionsToRedo(s) },
  { kinds: ['needs_change_asked', 'outlets_change_asked', 'cabinets_change_asked', 'lights_change_asked', 'doors_change_asked', 'aircons_change_asked'], waiting: (s) => s.listsAsked?.length },
  { kinds: ['proposal_change_asked'], waiting: (s) => s.proposalsAsked?.length },
  { kinds: ['change_order_approved', 'change_order_rejected'], waiting: (s) => (s.crewResultsToTell?.length ?? 0) + (s.changeOrdersToShift?.length ?? 0) },
]

const answeredSelections: readonly ActivityKind[] = ['selections_confirmed', 'selections_kept']

export function answersSelections({ kind }: Activity): boolean {
  return answeredSelections.includes(kind)
}

const signatures: readonly ActivityKind[] = ['quote_confirmed', 'design_agreement_signed', 'construction_contract_signed', 'case_accepted', 'handover_signed', 'settlement_signed']

export function isSignature({ kind }: Activity): boolean {
  return signatures.includes(kind)
}

const listedOnceArchived: readonly ActivityKind[] = ['transfer_reported', 'repair_reported', 'defect_reported', 'client_request']

export type SplitActivity = { waiting: Activity[]; others: Activity[] }

export function splitListed({ activities, since }: { activities: Activity[]; since: string }, cases: Pick<Case, 'id' | 'summary'>[], waitingIntakes: number[]): SplitActivity {
  const summaries = new Map(cases.map(({ id, summary }) => [id, summary]))
  const counted = new Map<string, number>()
  const stillWaits = (activity: Activity) => {
    if (activity.kind === 'intake_submitted') {
      return waitingIntakes.includes(activity.intakeId ?? 0)
    }
    if (activity.archived && listedOnceArchived.includes(activity.kind)) {
      return false
    }
    if (activity.archived || answersSelections(activity) || isSignature(activity)) {
      return activity.at >= since
    }
    const summary = summaries.get(activity.caseId)
    const index = listedAbove.findIndex(({ kinds }) => kinds.includes(activity.kind))
    if (!summary || index < 0 || activity.handled) {
      return false
    }
    const key = `${activity.caseId}-${index}`
    const already = counted.get(key) ?? 0
    if (already >= (listedAbove[index].waiting(summary) ?? 0)) {
      return false
    }
    counted.set(key, already + 1)
    return true
  }
  const split: SplitActivity = { waiting: [], others: [] }
  for (const activity of newestFirst(activities)) {
    split[stillWaits(activity) ? 'waiting' : 'others'].push(activity)
  }
  return split
}

export function recentReplies({ waiting: [newest], others }: SplitActivity): Activity[] {
  return newest && others.length > 0 && newest.at > others[0].at ? [newest, ...others] : others
}
