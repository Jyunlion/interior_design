import type { AddedWork, Case, CaseCrewAssignment, CrewContactInput, CrewReadiness, DelayRisk, ScheduledCrew, ShiftNotice, WorkCalendar } from '../api/types.ts'
import { unseenChangeText } from './crewChanges.ts'
import { shortRange } from './crewDateChange.ts'
import { assignmentInsuranceWarning } from './crewInsurance.ts'
import { startsSoon } from './crewReadiness.ts'
import { leftToTell } from './shiftNotices.ts'
import { sharedSiteDays } from './siteOverlap.ts'

export type SilentCrew = { visit: CaseCrewAssignment; reason: string }

export type Overlap = { key: string; text: string }

export type SiteReminder =
  | { kind: 'delay'; risks: DelayRisk[] }
  | { kind: 'shift'; notices: ShiftNotice[] }
  | { kind: 'added'; added: AddedWork[] }
  | { kind: 'silent'; crews: SilentCrew[] }
  | { kind: 'unscheduled'; trades: string[] }
  | { kind: 'insurance'; visits: ScheduledCrew[] }
  | { kind: 'overlap'; overlaps: Overlap[] }
  | { kind: 'directory'; contacts: CrewContactInput[] }

type Sources = {
  caseData: Case
  visits: CaseCrewAssignment[]
  notices: ShiftNotice[]
  unlisted: CrewContactInput[]
  today: string
}

export function silentCrews(visits: CaseCrewAssignment[], today: string, readiness: CrewReadiness[] = []): SilentCrew[] {
  const notAsked = new Set(readiness.filter(({ gaps }) => gaps.some((gap) => gap.kind === 'crew' && !gap.sent)).map(({ assignmentId }) => assignmentId))
  return visits.flatMap((visit) => {
    if (visit.reschedule || visit.doneAt !== null || visit.endsOn < today || !startsSoon(visit.startsOn, today)) {
      return []
    }
    if (unseenChangeText(visit) !== '') {
      return [{ visit, reason: '改過的內容還沒看' }]
    }
    return visit.confirmedAt === null && visit.startsOn >= today && !notAsked.has(visit.id) ? [{ visit, reason: '還沒確認進場' }] : []
  })
}

export function silentReasons(crews: SilentCrew[]): { reason: string; crews: SilentCrew[] }[] {
  return [...new Set(crews.map(({ reason }) => reason))].map((reason) => ({ reason, crews: crews.filter((crew) => crew.reason === reason) }))
}

export function overlapsAhead(visits: CaseCrewAssignment[], calendar: WorkCalendar | undefined, today: string): Overlap[] {
  const ahead = visits.filter(({ doneAt, endsOn }) => doneAt === null && endsOn >= today).map((visit) => (visit.startsOn < today ? { ...visit, startsOn: today } : visit))
  return ahead.flatMap((visit, index) =>
    sharedSiteDays(ahead.slice(index + 1), visit, calendar).map((other) => ({ key: `${visit.id}-${other.id}`, text: `${visit.trade}和${other.trade} ${other.days((startsOn, endsOn) => shortRange({ startsOn, endsOn }))}` })),
  )
}

function insuranceShort(visits: ScheduledCrew[], today: string): ScheduledCrew[] {
  const byCrew = new Map(
    visits
      .filter((visit) => assignmentInsuranceWarning(visit, today)?.level === 'danger')
      .reverse()
      .map((visit) => [visit.insurance?.contactId ?? visit.crewName, visit]),
  )
  return [...byCrew.values()].reverse()
}

export function siteReminders({ caseData, visits, notices, unlisted, today }: Sources): SiteReminder[] {
  const { summary, stage, workCalendar, unscheduledTrades = [] } = caseData
  const added = summary?.addedAfterDone ?? []
  const neverScheduled = stage?.phase === 'unscheduled' ? unscheduledTrades.filter((trade) => !added.some((work) => work.trade === trade)) : []
  const listed: SiteReminder[] = [
    { kind: 'delay', risks: summary?.delayRisks ?? [] },
    { kind: 'shift', notices },
    { kind: 'added', added },
    { kind: 'silent', crews: silentCrews(visits, today, summary?.crewReadiness) },
    { kind: 'unscheduled', trades: neverScheduled },
    { kind: 'insurance', visits: insuranceShort(visits, today) },
    { kind: 'overlap', overlaps: overlapsAhead(visits, workCalendar, today) },
    { kind: 'directory', contacts: unlisted },
  ]
  return listed.filter((reminder) => sizeOf(reminder) > 0)
}

function sizeOf(reminder: SiteReminder): number {
  switch (reminder.kind) {
    case 'delay':
      return reminder.risks.length
    case 'shift':
      return reminder.notices.length
    case 'added':
      return reminder.added.length
    case 'silent':
      return reminder.crews.length
    case 'unscheduled':
      return reminder.trades.length
    case 'insurance':
      return reminder.visits.length
    case 'overlap':
      return reminder.overlaps.length
    case 'directory':
      return reminder.contacts.length
  }
}

function delayText(risks: DelayRisk[]): string {
  const unreported = risks.filter(({ kind }) => kind === 'unreported').length
  return [unreported > 0 && `${unreported} 組該完工還沒回報`, unreported < risks.length && '完工日可能延誤'].filter(Boolean).join('，')
}

export function siteReminderText(reminder: SiteReminder): string {
  const count = sizeOf(reminder)
  switch (reminder.kind) {
    case 'delay':
      return delayText(reminder.risks)
    case 'shift':
      return `順延還有 ${reminder.notices.reduce((left, notice) => left + leftToTell(notice), 0)} 位沒通知`
    case 'added':
      return `${count} 個追加的工種還沒排`
    case 'silent':
      return `${count} 組師傅還沒回覆`
    case 'unscheduled':
      return `${count} 個工種還沒排`
    case 'insurance':
      return `${count} 位意外險會過期`
    case 'overlap':
      return `${count} 段同時在場`
    case 'directory':
      return `${count} 位還沒在通訊錄`
  }
}
