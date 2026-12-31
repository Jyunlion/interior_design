import { addDays } from './dateText.ts'
import type { TaskGroup } from './taskOrder.ts'
import { todayTaskOrder } from './taskOrder.ts'

export type Ranked = { group?: TaskGroup; dueOn?: string; overdue?: boolean; siteDay?: string; waitingDays?: number }

export type Urgency = 'standstill' | 'blocking' | 'dueToday' | 'answer' | 'site' | 'soon' | 'money' | 'later'

const urgencies: readonly Urgency[] = ['standstill', 'blocking', 'dueToday', 'answer', 'site', 'soon', 'money', 'later']

const longestWaitFirst: readonly Urgency[] = ['standstill', 'answer', 'site']

const blockingWithinDays = 2
const answerDayWithinDays = 7

const standstillGroups: readonly TaskGroup[] = ['crewIssuesWaiting', 'crewChangeDrafts', 'crewResults']

const answerGroups: readonly TaskGroup[] = ['crewReschedules', 'standInAnswers', 'transferReports', 'clientReplies', 'defectReports', 'archivedReplies', 'workOrders', 'crewIssues', 'selectionsToRedo']

const moneyGroups: readonly TaskGroup[] = ['payables', 'overduePayments', 'billing', 'overdueDeposits', 'crewClaims', 'crewPayUnset', 'unpaidLabor', 'overpayments']

const moneyThatCanWait: readonly TaskGroup[] = ['crewClaims', 'crewPayUnset', 'unpaidLabor', 'overpayments']

export function isStandstill(group: TaskGroup | undefined): boolean {
  return group !== undefined && standstillGroups.includes(group)
}

function blocks(siteDay: string, today: string): boolean {
  return siteDay >= today && siteDay <= addDays(today, blockingWithinDays)
}

export function pressingDay(siteDays: string[], today: string): string | undefined {
  const sorted = [...siteDays].sort()
  return sorted.find((day) => blocks(day, today)) ?? sorted[0]
}

export function urgencyOf({ group, dueOn, overdue, siteDay }: Ranked, today: string): Urgency {
  if (isStandstill(group)) {
    return 'standstill'
  }
  if (siteDay && blocks(siteDay, today)) {
    return 'blocking'
  }
  if (group === 'todos' && (overdue || (dueOn && dueOn <= today))) {
    return 'dueToday'
  }
  if (group && answerGroups.includes(group)) {
    return 'answer'
  }
  if (siteDay && siteDay < today) {
    return 'site'
  }
  if (group && moneyGroups.includes(group)) {
    return 'money'
  }
  return overdue || group === 'clientLate' || (dueOn && dueOn <= addDays(today, 1)) ? 'soon' : 'later'
}

export function comesFirst(ranked: Ranked, today: string): boolean {
  const urgency = urgencyOf(ranked, today)
  return urgency === 'money' ? !(ranked.group && moneyThatCanWait.includes(ranked.group)) : urgency !== 'later'
}

const groupsInOrder: readonly TaskGroup[] = [...standstillGroups, ...answerGroups, ...todayTaskOrder.filter((group) => !standstillGroups.includes(group) && !answerGroups.includes(group))]

function groupOrder({ group }: Ranked): number {
  return group ? groupsInOrder.indexOf(group) : groupsInOrder.length
}

function dayOrder({ dueOn, siteDay }: Ranked, urgency: Urgency, today: string): string {
  const undated = '9999'
  switch (urgency) {
    case 'blocking':
      return siteDay ?? undated
    case 'answer':
      return siteDay && siteDay <= addDays(today, answerDayWithinDays) ? siteDay : undated
    case 'standstill':
    case 'site':
      return undated
    case 'soon':
    case 'dueToday':
      return dueOn || today
    default:
      return dueOn || undated
  }
}

export function compareRank(a: Ranked, b: Ranked, today: string): number {
  const urgency = urgencyOf(a, today)
  const other = urgencyOf(b, today)
  const byGroup = groupOrder(a) - groupOrder(b)
  const byWait = (b.waitingDays ?? 0) - (a.waitingDays ?? 0)
  return (
    urgencies.indexOf(urgency) - urgencies.indexOf(other) ||
    dayOrder(a, urgency, today).localeCompare(dayOrder(b, other, today)) ||
    (longestWaitFirst.includes(urgency) ? byWait || byGroup : byGroup || byWait)
  )
}
