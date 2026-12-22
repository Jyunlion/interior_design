import type { Case, CrewInsurance, ScheduledCrew } from '../api/types.ts'
import { formatShortDateTime } from './format.ts'
import { formatDay, formatDayRange } from './schedule.ts'
import { daysBetween } from './todos.ts'

export const insuranceDueDays = 14

export type InsuranceStatus = { kind: 'none' } | { kind: 'expired' } | { kind: 'soon'; days: number } | { kind: 'valid' }

export type InsuranceWarning = { level: 'danger' | 'hint'; text: string; contactId?: number }

export function formatExpiry(isoDate: string): string {
  const [year, month, day] = isoDate.split('-').map(Number)
  return `${year}/${month}/${day}`
}

export function insuranceStatus(expiresOn: string, today: string): InsuranceStatus {
  if (!expiresOn) {
    return { kind: 'none' }
  }
  const days = daysBetween(today, expiresOn)
  if (days < 0) {
    return { kind: 'expired' }
  }
  return days <= insuranceDueDays ? { kind: 'soon', days } : { kind: 'valid' }
}

export function insuranceStatusLabel(status: InsuranceStatus): { text: string; badge: string } | null {
  switch (status.kind) {
    case 'expired':
      return { text: '已過期', badge: 'badge--warning' }
    case 'soon':
      return { text: status.days === 0 ? '今天到期' : `${status.days} 天內到期`, badge: 'badge--warning' }
    case 'valid':
      return { text: '有效', badge: 'badge--confirmed' }
    default:
      return null
  }
}

export function insuranceSourceLine(insurance: CrewInsurance): string {
  if (!insurance.updatedAt || !insurance.expiresOn) {
    return ''
  }
  const who = insurance.updatedBy === 'crew' ? '師傅自己填的' : '你填的'
  return `${who}・${formatShortDateTime(insurance.updatedAt)}`
}

function upcoming(assignment: ScheduledCrew, today: string): boolean {
  return assignment.doneAt === null && assignment.endsOn >= today
}

export function assignmentInsuranceWarning(assignment: ScheduledCrew, today: string): InsuranceWarning | null {
  if (!upcoming(assignment, today) || (!assignment.crewName && !assignment.crewPhone)) {
    return null
  }
  const insurance = assignment.insurance
  const expiresOn = insurance?.expiresOn ?? ''
  if (!expiresOn) {
    return { level: 'hint', text: '還沒記意外險到期日', contactId: insurance?.contactId }
  }
  if (assignment.endsOn <= expiresOn) {
    return null
  }
  const text = expiresOn < today ? `意外險已於 ${formatDay(expiresOn)}到期` : `意外險 ${formatDay(expiresOn)}到期，排程到 ${formatDay(assignment.endsOn)}`
  return { level: 'danger', text, contactId: insurance?.contactId }
}

export function uninsuredOnDay(assignment: ScheduledCrew, isoDate: string): boolean {
  const expiresOn = assignment.insurance?.expiresOn ?? ''
  return assignment.doneAt === null && expiresOn !== '' && isoDate > expiresOn
}

export function expiredCrewCount(assignments: ScheduledCrew[], today: string): number {
  const keys = new Set(
    assignments
      .filter((assignment) => assignmentInsuranceWarning(assignment, today)?.level === 'danger')
      .map((assignment) => assignment.insurance?.contactId ?? assignment.crewName),
  )
  return keys.size
}

type RosterEntry = { name: string; trades: string[]; phone: string; dates: string[]; expiresOn: string; note: string }

function rosterKey(assignment: ScheduledCrew): string {
  if (assignment.insurance) {
    return `contact:${assignment.insurance.contactId}`
  }
  return assignment.crewName ? `name:${assignment.crewName}` : `trade:${assignment.trade}`
}

function rosterEntries(assignments: ScheduledCrew[], today: string): RosterEntry[] {
  const entries = new Map<string, RosterEntry>()
  for (const assignment of assignments.filter((a) => upcoming(a, today))) {
    const key = rosterKey(assignment)
    const entry = entries.get(key) ?? {
      name: assignment.crewName || `${assignment.trade}師傅`,
      trades: [],
      phone: '',
      dates: [],
      expiresOn: assignment.insurance?.expiresOn ?? '',
      note: assignment.insurance?.note ?? '',
    }
    if (!entry.trades.includes(assignment.trade)) {
      entry.trades.push(assignment.trade)
    }
    entry.phone ||= assignment.crewPhone || assignment.insurance?.phone || ''
    entry.dates.push(formatDayRange(assignment.startsOn, assignment.endsOn))
    entries.set(key, entry)
  }
  return [...entries.values()]
}

function insuranceLine(entry: RosterEntry): string {
  if (!entry.expiresOn) {
    return '意外險：未提供'
  }
  const expiry = entry.note ? `${formatExpiry(entry.expiresOn)}（${entry.note}）` : formatExpiry(entry.expiresOn)
  return `意外險到期：${expiry}`
}

export function uninsuredCrewNames(assignments: ScheduledCrew[], today: string): string[] {
  return rosterEntries(assignments, today)
    .filter((entry) => !entry.expiresOn)
    .map((entry) => entry.name)
}

type RosterCase = Pick<Case, 'name' | 'address'> & { startOn?: string; finishOn?: string }

function rosterPeriod(caseData: RosterCase, assignments: ScheduledCrew[], today: string): string {
  const upcomingList = assignments.filter((assignment) => upcoming(assignment, today))
  if (upcomingList.length === 0 && !caseData.startOn && !caseData.finishOn) {
    return ''
  }
  const starts = upcomingList.map((assignment) => assignment.startsOn).sort()
  const ends = upcomingList.map((assignment) => assignment.endsOn).sort()
  const startsOn = caseData.startOn || starts[0] || ''
  const endsOn = caseData.finishOn || ends[ends.length - 1] || ''
  if (!startsOn || !endsOn) {
    return formatDay(startsOn || endsOn)
  }
  return formatDayRange(startsOn, endsOn)
}

export function hasRoster(assignments: ScheduledCrew[], today: string): boolean {
  return assignments.some((assignment) => upcoming(assignment, today))
}

export function crewRosterText(caseData: RosterCase, assignments: ScheduledCrew[], today: string): string {
  const lines = ['施工人員名冊', `案名：${caseData.name}`, `案場：${caseData.address || caseData.name}`]
  const period = rosterPeriod(caseData, assignments, today)
  if (period) {
    lines.push(`施工期間：${period}`)
  }
  lines.push(`製表日期：${formatExpiry(today)}`)
  rosterEntries(assignments, today).forEach((entry, index) => {
    lines.push(
      `${index + 1}. ${entry.name}（${entry.trades.join('、')}）`,
      `   電話：${entry.phone || '未提供'}`,
      `   施工日期：${entry.dates.join('、')}`,
      `   ${insuranceLine(entry)}`,
    )
  })
  return lines.join('\n')
}
