import { waitingClientAnchor } from './attention.ts'
import type { CaseTabKey, MoneyView, QuoteView, SiteView } from './caseTabs.ts'
import { crewClaimsAnchor } from './crewClaims.ts'
import { crewRequestsAnchor } from './crewRequests.ts'
import { formatDay } from './schedule.ts'
import { todayTaskOrder, type TaskGroup } from './todayTasks.ts'
import { caseTodosAnchor, dueLabel, dueState } from './todos.ts'
import { warrantyCheckinAnchor } from './warranty.ts'

export const caseSections = [waitingClientAnchor, caseTodosAnchor, crewRequestsAnchor, crewClaimsAnchor, warrantyCheckinAnchor] as const

export type CaseSection = (typeof caseSections)[number]

export type CaseAlertSource = CaseSection | 'settlement'

type CaseAlertTarget = { section: CaseSection } | { tab: CaseTabKey | SiteView | MoneyView | QuoteView } | { to: string }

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
  standstill?: boolean
  money?: boolean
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

function neverFolded(alert: CaseAlert): boolean {
  return Boolean(alert.standstill || alert.money)
}

function urgency(alert: CaseAlert, today: string): number {
  if (alert.standstill) {
    return 0
  }
  if (alertOverdue(alert, today)) {
    return 1
  }
  if (alert.onSite) {
    return 2
  }
  if (alert.dueOn === today || (!alert.dueOn && alert.money)) {
    return 3
  }
  return alert.dueOn ? 4 : 5
}

function homeRank(alert: CaseAlert): number {
  const rank = alert.like ? todayTaskOrder.indexOf(alert.like) : -1
  return rank < 0 ? todayTaskOrder.length : rank
}

function sortDay(alert: CaseAlert, today: string): string {
  return alert.dueOn ?? (alert.onSite ? today : '')
}

export function sortCaseAlerts(alerts: CaseAlert[], today: string): CaseAlert[] {
  return [...alerts].sort(
    (a, b) => urgency(a, today) - urgency(b, today) || sortDay(a, today).localeCompare(sortDay(b, today)) || homeRank(a) - homeRank(b) || (b.waitingDays ?? 0) - (a.waitingDays ?? 0),
  )
}

type SplitAlerts = { all: CaseAlert[]; shown: CaseAlert[]; folded: CaseAlert[] }

export function splitCaseAlerts(alerts: CaseAlert[], today: string): SplitAlerts {
  const sorted = sortCaseAlerts(alerts, today)
  const room = Math.max(1, shownAlerts - sorted.filter(neverFolded).length)
  const foldable = sorted.filter((alert) => !neverFolded(alert))
  const kept = new Set(foldable.slice(0, room))
  const onSite = foldable.find((alert) => alert.onSite)
  if (onSite) {
    kept.add(onSite)
  }
  const rest = foldable.filter((alert) => !kept.has(alert))
  const folded = rest.length > 1 ? new Set(rest) : new Set<CaseAlert>()
  return { all: sorted, shown: sorted.filter((alert) => !folded.has(alert)), folded: sorted.filter((alert) => folded.has(alert)) }
}
