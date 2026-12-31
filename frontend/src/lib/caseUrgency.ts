import type { Case, CaseSummary, CrewReadiness } from '../api/types.ts'
import { focusCounts } from './caseFocus.ts'
import { rescheduleDay, untoldDatesDay } from './crewDatesPending.ts'
import { casePageReadiness, homeReadiness } from './crewReadiness.ts'
import { crewFixDue, crewFixSiteDay } from './crewFixes.ts'
import { delayRiskDay } from './delayRisk.ts'
import { unseenByCrews } from './drawingUpdates.ts'
import { permitWarning } from './permitWarning.ts'
import { daysPastFinish } from './plannedDates.ts'
import { standInAnswersDay } from './standInAnswers.ts'
import { todayTaskOrder, type TaskGroup } from './taskOrder.ts'
import { comesFirst, pressingDay } from './taskRank.ts'

type Readiness = (summary: CaseSummary, today: string) => CrewReadiness[]

export function dueDay(group: TaskGroup, { summary, finishOn, warranty }: Case, today: string, readiness: Readiness = homeReadiness): string | undefined {
  switch (group) {
    case 'todos':
      return today
    case 'crewReschedules':
      return rescheduleDay(summary, today)
    case 'standInAnswers':
      return standInAnswersDay(summary, today)
    case 'crewDatesUntold':
      return untoldDatesDay(summary, today)
    case 'crewFixes':
      return crewFixDue(summary, today)
    case 'delayRisk':
      return delayRiskDay(summary.delayRisks ?? [])
    case 'crewReadiness':
      return readiness(summary, today)[0]?.startsOn
    case 'drawingUpdates':
      return unseenByCrews(summary).map(({ startsOn }) => startsOn).sort()[0]
    case 'selectionsToOrder':
      return (summary.selectionsToOrder ?? []).map((due) => due.orderBy || due.crewStartsOn).sort()[0]
    case 'designSteps':
      return summary.designStepsDue?.[0]?.dueOn
    case 'crewRequests':
      return summary.nextCrewRequest?.neededOn
    case 'materialOrders':
      return summary.materialOrdersOverdue ? today : undefined
    case 'warrantyCheckin':
      return warranty?.endsOn
    case 'lateFinish':
      return finishOn
    default:
      return undefined
  }
}

export function siteDay(group: TaskGroup, { summary }: Case, today: string, readiness: Readiness = homeReadiness): string | undefined {
  switch (group) {
    case 'crewReschedules':
      return rescheduleDay(summary, today)
    case 'standInAnswers':
      return standInAnswersDay(summary, today)
    case 'crewDatesUntold':
      return untoldDatesDay(summary, today)
    case 'crewFixes':
      return crewFixSiteDay(summary, today)
    case 'crewReadiness':
      return pressingDay(readiness(summary, today).map(({ startsOn }) => startsOn), today)
    case 'drawingUpdates':
      return pressingDay(unseenByCrews(summary).map(({ startsOn }) => startsOn), today)
    case 'selectionsToOrder':
      return pressingDay((summary.selectionsToOrder ?? []).map(({ crewStartsOn }) => crewStartsOn), today)
    case 'crewRequests':
      return summary.nextCrewRequest?.neededOn
    default:
      return undefined
  }
}

export function caseCount(group: TaskGroup, { summary }: Case, today: string): number {
  switch (group) {
    case 'billing':
      return (summary.billingReady ?? 0) + (summary.retentionDue ?? 0)
    case 'invoiceReady':
      return summary.invoiceReady ?? 0
    default:
      return group in focusCounts ? focusCounts[group as keyof typeof focusCounts](summary, today) : 1
  }
}

const handledAboveTheTabs: readonly TaskGroup[] = ['todos', 'crewRequests', 'crewClaims', 'clientLate', 'unsentShares']

function waits(group: TaskGroup, c: Case, today: string): boolean {
  const { summary } = c
  switch (group) {
    case 'leads':
    case 'crewWeek':
    case 'samplesDue':
    case 'archivedReplies':
    case 'stopNotice':
    case 'resume':
      return false
    case 'payables':
      return Boolean(summary.payablesDue)
    case 'todos':
      return Boolean(summary.todosDue)
    case 'overpayments':
      return Boolean(summary.overpaymentDue)
    case 'lateFinish':
      return daysPastFinish(c, today) > 0
    case 'permit':
      return Boolean(permitWarning(c))
    case 'crewReadiness':
      return casePageReadiness(summary, today).length > 0
    default:
      return caseCount(group, c, today) > 0
  }
}

export function caseKinds(c: Case, today: string): TaskGroup[] {
  return todayTaskOrder.filter((group) => !(c.archivedAt && handledAboveTheTabs.includes(group)) && waits(group, c, today))
}

export function urgentKinds(c: Case, today: string): TaskGroup[] {
  return caseKinds(c, today).filter((group) => comesFirst({ group, dueOn: dueDay(group, c, today, casePageReadiness), siteDay: siteDay(group, c, today, casePageReadiness) }, today))
}
