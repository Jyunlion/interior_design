import type { Activity, ActivityKind, Case, TaskSnoozeClearInput } from '../api/types.ts'
import { taipeiDay } from './dateText.ts'
import type { HomeTask } from './homeTasks.ts'
import type { TaskGroup } from './taskOrder.ts'

export type ReplyFeed = { waiting: Activity[]; since: string }

type Sources = ReplyFeed & { cases: Pick<Case, 'id' | 'summary'>[]; atTop: HomeTask[]; snoozed: TaskSnoozeClearInput[] }

const taskGroupsOf: Partial<Record<ActivityKind, TaskGroup[]>> = {
  crew_claim: ['crewClaims'],
  crew_request: ['crewRequests'],
  crew_issue: ['crewIssuesWaiting', 'crewIssues'],
  crew_done: ['crewDone'],
  crew_leftover_done: ['crewDone'],
  crew_rework_done: ['crewDone', 'crewFixes'],
  crew_reschedule: ['crewReschedules'],
  visit_answered: ['standInAnswers'],
  client_request: ['clientReplies'],
  appointment_reschedule: ['clientReplies'],
  needs_change_asked: ['clientReplies'],
  outlets_change_asked: ['clientReplies'],
  cabinets_change_asked: ['clientReplies'],
  lights_change_asked: ['clientReplies'],
  doors_change_asked: ['clientReplies'],
  aircons_change_asked: ['clientReplies'],
  proposal_change_asked: ['clientReplies'],
  transfer_reported: ['transferReports'],
  defect_reported: ['defectReports'],
  repair_reported: ['repairs'],
  selections_rejected: ['selectionsToRedo'],
  change_order_approved: ['crewResults', 'changeShifts'],
  change_order_rejected: ['crewResults'],
}

const alwaysListed: readonly ActivityKind[] = ['change_order_approved', 'change_order_rejected', 'selections_rejected', 'crew_reschedule', 'visit_answered', 'appointment_reschedule']

const oneAnswerAtATime: readonly ActivityKind[] = ['transfer_reported', 'visit_answered', 'repair_reported', 'selections_rejected']

const byItem = /^\w+-\d+\|/

function putOff({ caseId }: Activity, groups: TaskGroup[], snoozed: TaskSnoozeClearInput[]): boolean {
  return snoozed.some(({ taskKey, fingerprint }) => groups.some((group) => group === taskKey) && (!byItem.test(fingerprint) || fingerprint.startsWith(`${taskKey}-${caseId}|`)))
}

function readAtTop({ caseId }: Activity, groups: TaskGroup[], atTop: HomeTask[]): boolean {
  return atTop.some(({ group, items: [head] }) => groups.includes(group) && head.caseId === caseId && (head.waitingDays ?? 0) <= 1)
}

function olderOnesWait({ kind, caseId }: Activity, groups: TaskGroup[], { cases, since }: Sources): boolean {
  const waitingSince = cases.find(({ id }) => id === caseId)?.summary.waitingSince
  const sinceDay = taipeiDay(since)
  return oneAnswerAtATime.includes(kind) && groups.some((group) => (waitingSince?.[group] ?? sinceDay) < sinceDay)
}

export function freshReplies(sources: Sources): Activity[] {
  const { waiting, since, atTop, snoozed } = sources
  const justIn = waiting.filter((activity) => {
    const groups = taskGroupsOf[activity.kind] ?? []
    if (activity.at < since || putOff(activity, groups, snoozed)) {
      return false
    }
    const sameKind = waiting.filter(({ kind, caseId }) => kind === activity.kind && caseId === activity.caseId)
    return !olderOnesWait(activity, groups, sources) || sameKind.at(-1) !== activity
  })
  const [newest, ...older] = justIn.sort((a, b) => b.at.localeCompare(a.at))
  const notBelow = (activity: Activity) => alwaysListed.includes(activity.kind) || !readAtTop(activity, taskGroupsOf[activity.kind] ?? [], atTop)
  const rest = older.filter(notBelow)
  return newest && (rest.length > 0 || notBelow(newest)) ? [newest, ...rest] : []
}
