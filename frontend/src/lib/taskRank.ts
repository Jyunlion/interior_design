import { addDays } from './schedule.ts'
import { todayTaskOrder, type TaskGroup } from './todayTasks.ts'

export type Ranked = { group?: TaskGroup; dueOn?: string; overdue?: boolean; onSite?: boolean; waitingDays?: number }

export type Urgency = 'standstill' | 'answer' | 'site' | 'soon' | 'money' | 'later'

const urgencies: readonly Urgency[] = ['standstill', 'answer', 'site', 'soon', 'money', 'later']

const inGroupOrder: readonly Urgency[] = ['standstill', 'answer', 'site']

const standstillGroups: readonly TaskGroup[] = ['crewIssuesWaiting', 'crewChangeDrafts', 'crewResults', 'workOrders']

const answerGroups: readonly TaskGroup[] = ['clientReplies', 'workOrders', 'crewIssues', 'selectionsToRedo']

const moneyGroups: readonly TaskGroup[] = ['payables', 'overduePayments', 'transferReports', 'billing', 'overdueDeposits', 'crewClaims', 'unpaidLabor', 'overpayments']

export function isStandstill(group: TaskGroup | undefined): boolean {
  return group !== undefined && standstillGroups.includes(group)
}

export function ranksByKind(urgency: Urgency): boolean {
  return inGroupOrder.includes(urgency)
}

export function urgencyOf({ group, dueOn, overdue, onSite }: Ranked, today: string): Urgency {
  if (isStandstill(group)) {
    return 'standstill'
  }
  if (group && answerGroups.includes(group)) {
    return 'answer'
  }
  if (onSite) {
    return 'site'
  }
  if (group && moneyGroups.includes(group)) {
    return 'money'
  }
  return overdue || group === 'clientLate' || (dueOn && dueOn <= addDays(today, 1)) ? 'soon' : 'later'
}

const groupsInOrder: readonly TaskGroup[] = [...standstillGroups, ...answerGroups, ...todayTaskOrder.filter((group) => !standstillGroups.includes(group) && !answerGroups.includes(group))]

function groupOrder({ group }: Ranked): number {
  return group ? groupsInOrder.indexOf(group) : groupsInOrder.length
}

function dayOrder({ dueOn }: Ranked, urgency: Urgency, today: string): string {
  return dueOn || (urgency === 'soon' ? today : '9999')
}

export function compareRank(a: Ranked, b: Ranked, today: string): number {
  const urgency = urgencyOf(a, today)
  const other = urgencyOf(b, today)
  const byGroup = groupOrder(a) - groupOrder(b)
  return (
    urgencies.indexOf(urgency) - urgencies.indexOf(other) ||
    (ranksByKind(urgency) ? byGroup : 0) ||
    dayOrder(a, urgency, today).localeCompare(dayOrder(b, other, today)) ||
    byGroup ||
    (b.waitingDays ?? 0) - (a.waitingDays ?? 0)
  )
}
