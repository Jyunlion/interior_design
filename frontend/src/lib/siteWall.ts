import type { Case, PlanPinKind, SharedPlan, SiteWallNote, SiteWallPrivacy, SiteWallTrade, SiteWallVisit, WorkCalendar } from '../api/types.ts'
import { clientInCaseName } from './crewCaseName.ts'
import { doorPending } from './doors.ts'
import { airconPending } from './aircons.ts'
import { cabinetPending } from './cabinets.ts'
import { lightPending } from './lights.ts'
import { outletPending } from './outlets.ts'
import { shareUrl } from './share.ts'
import { isWeekdayReason, offDaysBetween } from './workCalendar.ts'

const weekdays = ['日', '一', '二', '三', '四', '五', '六']
const fromMonday = [1, 2, 3, 4, 5, 6, 0]
const extraOffDay = '不施工日'
const maxOffDays = 8

export const privacyText: Record<SiteWallPrivacy, string> = {
  code: '像密碼或鑰匙',
  client: '提到業主',
  phone: '有手機號碼',
  money: '提到金額',
}

export function weekdayOf(isoDate: string): string {
  return weekdays[new Date(`${isoDate}T00:00:00Z`).getUTCDay()]
}

export function shortDay(isoDate: string): string {
  const [, month, day] = isoDate.split('-').map(Number)
  return `${month}/${day}`
}

export function weekdayRuns(days: number[]): string {
  const places = days.map((day) => fromMonday.indexOf(day)).sort((a, b) => a - b)
  const inARow = places.every((place, index) => place === places[0] + index)
  const names = places.map((place) => weekdays[fromMonday[place]])
  return inARow && names.length > 2 ? `週${names[0]}～週${names[names.length - 1]}` : `週${names.join('、')}`
}

export function openDays(calendar: WorkCalendar): string {
  const open = fromMonday.filter((day) => !calendar.offWeekdays.includes(day))
  if (open.length === 0) {
    return ''
  }
  return open.length === 7 ? '每天' : weekdayRuns(open)
}

export function closedDays(calendar: WorkCalendar): string {
  const closed = calendar.offWeekdays.length > 0 ? weekdayRuns(calendar.offWeekdays) : ''
  const holidays = calendar.offDates.some(({ reason }) => reason !== extraOffDay) ? '國定假日' : ''
  return [closed, holidays].filter(Boolean).join('、')
}

export function comingVisits(trades: SiteWallTrade[]): (SiteWallVisit & { trade: string })[] {
  return trades
    .flatMap(({ trade, visits }) => visits.filter(({ done }) => !done).map((visit) => ({ ...visit, trade })))
    .sort((a, b) => a.startsOn.localeCompare(b.startsOn) || a.endsOn.localeCompare(b.endsOn) || a.id - b.id)
}

export function offDaysAhead(calendar: WorkCalendar, visits: SiteWallVisit[], today: string): { days: string[]; more: number } {
  const last = visits.reduce((latest, { endsOn }) => (endsOn > latest ? endsOn : latest), today)
  const groups: { from: string; to: string; reason: string }[] = []
  const named = offDaysBetween(calendar, today, last).filter(({ reason }) => !isWeekdayReason(reason))
  for (const { date, reason } of named) {
    const latest = groups[groups.length - 1]
    if (latest?.reason === reason && nextDay(latest.to) === date) {
      latest.to = date
    } else {
      groups.push({ from: date, to: date, reason })
    }
  }
  const days = groups
    .slice(0, maxOffDays)
    .map(({ from, to, reason }) => `${shortDay(from)}${to === from ? '' : `～${shortDay(to)}`}${reason === extraOffDay ? '' : ` ${reason}`}`)
  return { days, more: Math.max(0, groups.length - maxOffDays) }
}

function nextDay(isoDate: string): string {
  const day = new Date(`${isoDate}T00:00:00Z`)
  day.setUTCDate(day.getUTCDate() + 1)
  return day.toISOString().slice(0, 10)
}

export function onSiteToday(visits: SiteWallVisit[], calendar: WorkCalendar, today: string): boolean {
  return visits.some(({ startsOn, endsOn, done }) => !done && startsOn <= today && today <= endsOn) && offDaysBetween(calendar, today, today).length === 0
}

function dayNumber(isoDate: string): number {
  return Date.parse(`${isoDate}T00:00:00Z`) / 86_400_000
}

export function barsOf(visits: SiteWallVisit[]): { left: number; width: number }[] {
  const first = Math.min(...visits.map(({ startsOn }) => dayNumber(startsOn)))
  const days = Math.max(...visits.map(({ endsOn }) => dayNumber(endsOn))) - first + 1
  return visits.map(({ startsOn, endsOn }) => ({ left: ((dayNumber(startsOn) - first) / days) * 100, width: ((dayNumber(endsOn) - dayNumber(startsOn) + 1) / days) * 100 }))
}

export function placeOnPaper(caseData: Pick<Case, 'name' | 'clientName' | 'address'>): string {
  const named = clientInCaseName(caseData)
  return named ? named.suggestion : caseData.name
}

export function printedNotes(notes: SiteWallNote[], ticked: ReadonlySet<number>): string[] {
  return notes.filter((_, index) => ticked.has(index)).map(({ text }) => text)
}

export function publicNotes(notes: SiteWallNote[]): Set<number> {
  return new Set(notes.flatMap(({ private: reason }, index) => (reason ? [] : [index])))
}

export function scanUrl(token: string, trade?: SiteWallTrade): string {
  const visit = trade?.visits.find(({ done }) => !done) ?? trade?.visits[0]
  return shareUrl(token) + (visit ? `?v=${visit.id}` : '')
}

export function pinLabels(plans: SharedPlan[]): (kind: PlanPinKind, id: number) => string {
  const labels = new Map<string, string[]>()
  plans.forEach(({ marks }, index) => {
    for (const { kind, itemId, number } of marks) {
      const key = `${kind}:${itemId}`
      labels.set(key, [...(labels.get(key) ?? []), plans.length > 1 ? `${index + 1}-${number}` : String(number)])
    }
  })
  return (kind, id) => (labels.get(`${kind}:${id}`) ?? []).join('、')
}

export function openLists({ outletsOpen, outlets, cabinetsOpen, cabinets, lightsOpen, lights, doorsOpen, doors, airconsOpen, aircons }: Pick<SiteWallTrade, 'outletsOpen' | 'outlets' | 'cabinetsOpen' | 'cabinets' | 'lightsOpen' | 'lights' | 'doorsOpen' | 'doors' | 'airconsOpen' | 'aircons'>): string {
  return [(outletsOpen || outlets.some(outletPending)) && '開關插座', (lightsOpen || lights.some(lightPending)) && '燈具', (doorsOpen || doors.some(doorPending)) && '室內門', (airconsOpen || aircons.some(airconPending)) && '冷氣', (cabinetsOpen || cabinets.some(cabinetPending)) && '櫃體'].filter(Boolean).join('、')
}

export function tradesToPrint(trades: SiteWallTrade[]): SiteWallTrade[] {
  return trades.filter(({ visits }) => visits.some(({ done }) => !done))
}
