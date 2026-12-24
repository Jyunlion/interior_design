import { waitingClientAnchor } from './attention.ts'
import type { CaseTabTarget } from './caseTabs.ts'
import { crewClaimsAnchor } from './crewClaims.ts'
import { crewRequestsAnchor } from './crewRequests.ts'
import { formatDay } from './schedule.ts'
import { compareRank, urgencyOf, type Ranked } from './taskRank.ts'
import type { TaskGroup } from './todayTasks.ts'
import { caseTodosAnchor, dueLabel, dueState } from './todos.ts'
import { warrantyCheckinAnchor } from './warranty.ts'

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
  onSite?: boolean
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

export function urgentAlerts(alerts: CaseAlert[], today: string): CaseAlert[] {
  return sortCaseAlerts(alerts, today).filter((alert) => urgencyOf(ranked(alert), today) !== 'later')
}

export function leadingAlerts(alerts: CaseAlert[], today: string): CaseAlert[] {
  return urgentAlerts(alerts, today).slice(0, shownAlerts)
}

type SplitAlerts = { all: CaseAlert[]; shown: CaseAlert[]; folded: CaseAlert[]; foldedUrgent: number }

export function splitCaseAlerts(alerts: CaseAlert[], today: string): SplitAlerts {
  const all = sortCaseAlerts(alerts, today)
  const folded = all.slice(shownAlerts)
  return { all, shown: all.slice(0, shownAlerts), folded, foldedUrgent: folded.filter((alert) => urgencyOf(ranked(alert), today) !== 'later').length }
}
