import { waitingClientAnchor } from './attention.ts'
import type { CaseTabTarget } from './caseTabs.ts'
import { crewRequestsAnchor } from './crewRequests.ts'
import { compareRank, urgencyOf, type Ranked } from './taskRank.ts'
import { caseTodosAnchor, dueLabel, dueState } from './todos.ts'
import { formatDay } from './dateText.ts'
import { crewClaimsAnchor, warrantyCheckinAnchor } from './casePlaces.ts'
import type { TaskGroup } from './taskOrder.ts'

export const caseSections = [waitingClientAnchor, caseTodosAnchor, crewRequestsAnchor, crewClaimsAnchor, warrantyCheckinAnchor] as const

export type CaseSection = (typeof caseSections)[number]

export type CaseAlertSource = CaseSection | 'settlement'

type CaseAlertTarget = { section: CaseSection } | { tab: CaseTabTarget } | { to: string }

export type AlertLine = { kind: string; all: string; name: string; short: string; detail: string; total?: number }

export type CaseAlert = {
  key: string
  title: string
  amount?: number
  note?: string
  opens: CaseAlertTarget
  like?: TaskGroup
  dueOn?: string
  overdue?: boolean
  timing?: string
  waitingDays?: number
  siteDay?: string
  line?: AlertLine
  until?: CaseAlertSource
}

export type ReportCaseAlerts = (source: CaseAlertSource, alerts: CaseAlert[]) => void

const shownAlerts = 3

export function alertOverdue(alert: CaseAlert, today: string): boolean {
  return Boolean(alert.overdue) || dueState(alert.dueOn ?? '', today) === 'overdue'
}

export function alertTiming(alert: CaseAlert, today: string): string {
  if (alert.timing !== undefined) {
    return alert.timing
  }
  const due = alert.dueOn ?? ''
  const label = dueLabel(due, today)
  return label === formatDay(due) ? `${label}前` : label
}

function ranked({ like, ...alert }: CaseAlert): Ranked {
  return { ...alert, group: like }
}

export function sortCaseAlerts(alerts: CaseAlert[], today: string): CaseAlert[] {
  return [...alerts].sort((a, b) => compareRank(ranked(a), ranked(b), today))
}

function kindOf({ like }: CaseAlert): TaskGroup | undefined {
  return like === 'remind' ? 'clientLate' : like
}

function isUrgent(alert: CaseAlert, urgent: readonly TaskGroup[], today: string): boolean {
  const kind = kindOf(alert)
  return kind !== undefined && urgent.includes(kind) && urgencyOf(ranked(alert), today) !== 'later'
}

export function leadingAlerts(alerts: CaseAlert[], urgent: readonly TaskGroup[], today: string): CaseAlert[] {
  return sortCaseAlerts(alerts, today).filter((alert) => isUrgent(alert, urgent, today)).slice(0, shownAlerts)
}

type SplitAlerts = { all: CaseAlert[]; shown: CaseAlert[]; folded: CaseAlert[]; foldedUrgent: number }

export function splitCaseAlerts(alerts: CaseAlert[], urgent: readonly TaskGroup[], today: string): SplitAlerts {
  const all = sortCaseAlerts(alerts, today)
  const shown = all.slice(0, shownAlerts)
  const folded = all.slice(shownAlerts)
  const urgentIn = (rows: CaseAlert[]) => new Set(rows.filter((alert) => isUrgent(alert, urgent, today)).map(kindOf))
  const shownKinds = urgentIn(shown)
  return { all, shown, folded, foldedUrgent: [...urgentIn(folded)].filter((kind) => !shownKinds.has(kind)).length }
}
