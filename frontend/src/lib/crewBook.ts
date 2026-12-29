import type { CrewBookEntry, CrewBookVisit, CrewContact, CrewContactAssignment } from '../api/types.ts'
import { matchesContact, noTradeLabel } from './crews.ts'
import { daysBetween } from './todos.ts'
import { tradeKey } from './tradeKey.ts'
import { formatDay, addDays } from './dateText.ts'

export const bookDays = 14
const recentDays = 90
const maxRecent = 6
const shortList = 10

export type CrewListing = { contact: CrewContact; visits: CrewBookVisit[]; unpaid: number; lastCase: string }

export type CrewSection = { title: string; crews: CrewListing[]; folded?: boolean }

export type StripSpan = { from: number; days: number; confirmed: boolean }

export function crewListings(contacts: CrewContact[], book: CrewBookEntry[]): CrewListing[] {
  const entries = new Map(book.map((entry) => [entry.contactId, entry]))
  return contacts.map((contact) => ({ contact, visits: [], unpaid: 0, lastCase: '', ...entries.get(contact.id) }))
}

export function crewWhereabouts(visits: CrewBookVisit[], today: string, lastCase = ''): string {
  const here = visits.filter((visit) => visit.startsOn <= today && visit.endsOn >= today)
  if (here.length > 0) {
    const [first] = here
    const place = first.endsOn === today ? `今天在 ${first.caseName}` : `在 ${first.caseName}，到 ${formatDay(first.endsOn)}`
    return here.length > 1 ? `${place}，另外 ${here.length - 1} 處` : place
  }
  const next = visits.find((visit) => visit.startsOn > today)
  if (!next) {
    return lastCase ? `沒排，上次 ${lastCase}` : '沒排'
  }
  const entry = `${formatDay(next.startsOn)}進 ${next.caseName}`
  return next.startsOn < addDays(today, bookDays) ? entry : `沒排，${entry}`
}

export function stripSpans(visits: Pick<CrewBookVisit, 'startsOn' | 'endsOn' | 'confirmed'>[], today: string): StripSpan[] {
  return visits.flatMap(({ startsOn, endsOn, confirmed }) => {
    const from = Math.max(0, daysBetween(today, startsOn))
    const to = Math.min(bookDays - 1, daysBetween(today, endsOn))
    return to < from ? [] : [{ from, days: to - from + 1, confirmed }]
  })
}

export function bookedSoon({ visits }: Pick<CrewListing, 'visits'>, today: string): boolean {
  return stripSpans(visits, today).length > 0
}

export function stripMondays(today: string): { at: number; day: string }[] {
  return Array.from({ length: bookDays }, (_, at) => ({ at, day: addDays(today, at) })).filter(({ at, day }) => at > 0 && new Date(`${day}T00:00:00Z`).getUTCDay() === 1)
}

function freeFrom({ visits }: CrewListing, today: string): string {
  return visits.reduce((free, visit) => (visit.startsOn <= free && visit.endsOn >= free ? addDays(visit.endsOn, 1) : free), today)
}

export function freeToday(crew: CrewListing, today: string): boolean {
  return freeFrom(crew, today) === today
}

function tradesOf(contact: CrewContact): string[] {
  return contact.trades.length > 0 ? contact.trades : [noTradeLabel]
}

export type TradeChoice = { key: string; label: string; count: number }

export function tradeChoices(contacts: CrewContact[]): TradeChoice[] {
  const choices = new Map<string, TradeChoice>()
  for (const contact of contacts) {
    for (const [key, label] of new Map(tradesOf(contact).map((trade) => [tradeKey(trade), trade]))) {
      const known = choices.get(key)
      choices.set(key, { key, label: known?.label ?? label, count: (known?.count ?? 0) + 1 })
    }
  }
  const last = tradeKey(noTradeLabel)
  return [...choices.values()].sort((a, b) => Number(a.key === last) - Number(b.key === last) || b.count - a.count || a.label.localeCompare(b.label, 'zh-Hant'))
}

function doesTrade(contact: CrewContact, key: string): boolean {
  return tradesOf(contact).some((trade) => tradeKey(trade) === key)
}

function bookedAgain(crew: CrewListing, today: string): string {
  const free = freeFrom(crew, today)
  return crew.visits.find(({ startsOn }) => startsOn > free)?.startsOn ?? '9999'
}

function byFreeDay(crews: CrewListing[], today: string): CrewListing[] {
  return [...crews].sort((a, b) => freeFrom(a, today).localeCompare(freeFrom(b, today)) || bookedAgain(b, today).localeCompare(bookedAgain(a, today)))
}

function recentlyWorked(crews: CrewListing[], today: string): CrewListing[] {
  const since = addDays(today, -recentDays)
  const place = ({ contact, visits }: CrewListing) => (visits.length > 0 ? daysBetween(today, visits[0].startsOn) : daysBetween(contact.lastWorkedOn, today))
  return crews
    .filter(({ contact }) => contact.lastWorkedOn >= since)
    .sort((a, b) => Math.max(0, place(a)) - Math.max(0, place(b)))
    .slice(0, maxRecent)
}

export function crewSections(crews: CrewListing[], { trade, query }: { trade: string; query: string }, today: string): CrewSection[] {
  const found = crews.filter(({ contact }) => (!trade || doesTrade(contact, trade)) && matchesContact(contact, query))
  if (found.length === 0) {
    return []
  }
  if (trade || query.trim()) {
    const label = tradeChoices(crews.map(({ contact }) => contact)).find(({ key }) => key === trade)?.label
    return [{ title: label ?? '找到的師傅', crews: byFreeDay(found, today) }]
  }
  const recent = recentlyWorked(found, today)
  const others = found.filter((crew) => !recent.includes(crew))
  const folded = crews.length > shortList
  const sections = tradeChoices(others.map(({ contact }) => contact)).map(({ key, label }) => ({
    title: label,
    crews: byFreeDay(others.filter(({ contact }) => tradeKey(tradesOf(contact)[0]) === key), today),
    folded,
  }))
  return [{ title: '最近合作', crews: recent }, ...sections].filter((section) => section.crews.length > 0)
}

export function workAhead(assignments: CrewContactAssignment[], today: string): CrewContactAssignment[] {
  return assignments.filter(({ doneAt, archived, endsOn }) => !doneAt && !archived && endsOn >= today).sort((a, b) => a.startsOn.localeCompare(b.startsOn))
}
