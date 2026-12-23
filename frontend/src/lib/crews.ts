import type { Crew, CrewAssignment, CrewAssignmentInput, CrewContact, CrewContactAssignment, CrewContactInput, WorkCalendar } from '../api/types.ts'
import { crewGreeting } from './greeting.ts'
import { formatDay, formatDayRange, scheduledCrewsOnDay } from './schedule.ts'
import { sameTrade } from './tradeKey.ts'
import { crewCalendar, datesBetween, offReason } from './workCalendar.ts'

export function findCrew(crews: Crew[], name: string, trade: string): Crew | undefined {
  const wanted = name.trim()
  if (!wanted) {
    return undefined
  }
  const named = crews.filter((crew) => crew.name === wanted)
  return named.find((crew) => sameTrade(crew.trade, trade)) ?? named[0]
}

export function crewAutofill(crews: Crew[], input: CrewAssignmentInput, name: string): Partial<CrewAssignmentInput> {
  const crew = findCrew(crews, name, input.trade)
  const patch: Partial<CrewAssignmentInput> = { crewName: name }
  if (!crew) {
    return patch
  }
  if (!input.trade.trim()) {
    patch.trade = crew.trade
  }
  if (!input.crewPhone.trim() && crew.phone) {
    patch.crewPhone = crew.phone
  }
  return patch
}

export function crewOptions(crews: Crew[], trade: string): Crew[] {
  const wanted = trade.trim()
  if (!wanted) {
    return crews
  }
  return [...crews.filter((crew) => sameTrade(crew.trade, wanted)), ...crews.filter((crew) => !sameTrade(crew.trade, wanted))]
}

export function knownTrades(crews: Crew[]): string[] {
  return [...new Set(crews.map((crew) => crew.trade).filter(Boolean))]
}

export type Booking = { crewName: string; startsOn: string; endsOn: string; sundayWork?: boolean }

export function bookingRange(booking: Booking): { from: string; to: string } | null {
  if (!booking.crewName.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(booking.startsOn)) {
    return null
  }
  const to = booking.endsOn && booking.endsOn >= booking.startsOn ? booking.endsOn : booking.startsOn
  return { from: booking.startsOn, to }
}

export function bookingConflicts(assignments: CrewAssignment[], booking: Booking, calendar?: WorkCalendar, excludeId?: number): CrewAssignment[] {
  const range = bookingRange(booking)
  if (!range) {
    return []
  }
  const name = booking.crewName.trim()
  const own = crewCalendar(calendar, booking.sundayWork)
  const workDays = datesBetween(range.from, range.to).filter((day) => !offReason(own, day))
  return assignments.filter(
    (assignment) => assignment.id !== excludeId && assignment.crewName.trim() === name && workDays.some((day) => scheduledCrewsOnDay([assignment], day).length > 0),
  )
}

export function conflictNotice(name: string, conflicts: CrewAssignment[]): string {
  const places = conflicts.map((assignment) => `${assignment.caseName} ${formatDayRange(assignment.startsOn, assignment.endsOn)}`)
  return `${name.trim()}這段時間也排在：${places.join('、')}。確定師傅排得過來再送出。`
}

export function rescheduleConflictNotice(name: string, conflicts: CrewAssignment[]): string {
  const places = conflicts.map((assignment) => `${assignment.caseName} ${formatDayRange(assignment.startsOn, assignment.endsOn)}`)
  return `撞期：${name.trim()}新日期也排在 ${places.join('、')}。先跟師傅確認排得過來再採用。`
}

export const noTradeLabel = '未分類'

export function parseTrades(text: string): string[] {
  return [...new Set(text.split(/[、,，/／\s]+/).map((trade) => trade.trim()).filter(Boolean))]
}

export function parseAliases(text: string): string[] {
  return [...new Set(text.split(/[、,，/／\n]+/).map((alias) => alias.trim().replace(/\s+/g, ' ')).filter(Boolean))]
}

export function contactNames(contact: Pick<CrewContact, 'name' | 'aliases'>): string[] {
  return [contact.name, ...contact.aliases]
}

export function contactForPayee(contacts: CrewContact[], payee: string): CrewContact | undefined {
  const wanted = payee.trim()
  return wanted ? contacts.find((contact) => contactNames(contact).includes(wanted)) : undefined
}

export function importNotice(imported: number, candidates: number): string {
  if (imported > 0) {
    return `已從排程匯入 ${imported} 位師傅`
  }
  if (candidates > 0) {
    return '排程裡沒有新的師傅。下面是支出裡還沒加入通訊錄的付款對象，是師傅就按「加入」。'
  }
  return '排程和支出裡的付款對象都已經在通訊錄了'
}

export function telHref(phone: string): string {
  return `tel:${phone.replace(/[^\d+]/g, '')}`
}

export type TradeGroup = { trade: string; contacts: CrewContact[] }

export function contactsByTrade(contacts: CrewContact[]): TradeGroup[] {
  const groups = new Map<string, CrewContact[]>()
  for (const contact of contacts) {
    const trades = contact.trades.length > 0 ? contact.trades : [noTradeLabel]
    for (const trade of trades) {
      groups.set(trade, [...(groups.get(trade) ?? []), contact])
    }
  }
  const sorted = [...groups.entries()].map(([trade, list]) => ({ trade, contacts: list }))
  return [...sorted.filter((group) => group.trade !== noTradeLabel), ...sorted.filter((group) => group.trade === noTradeLabel)]
}

export function matchesContact(contact: CrewContact, query: string): boolean {
  const wanted = query.trim().toLowerCase()
  if (!wanted) {
    return true
  }
  const digits = wanted.replace(/\D/g, '')
  return (
    [...contactNames(contact), contact.lineId, contact.note, ...contact.trades].some((text) => text.toLowerCase().includes(wanted)) ||
    (digits.length >= 3 && contact.phone.replace(/\D/g, '').includes(digits))
  )
}

export function directoryCrews(contacts: CrewContact[]): Crew[] {
  return contacts.flatMap((contact) =>
    (contact.trades.length > 0 ? contact.trades : ['']).map((trade) => ({ name: contact.name, trade, phone: contact.phone, lastSeen: contact.lastWorkedOn })),
  )
}

export function mergeCrews(directory: Crew[], past: Crew[]): Crew[] {
  const listed = new Set(directory.map((crew) => crew.name))
  return [...directory, ...past.filter((crew) => !listed.has(crew.name))]
}

export function contactPatch(input: CrewAssignmentInput, contact: CrewContact, trade: string): Partial<CrewAssignmentInput> {
  const patch: Partial<CrewAssignmentInput> = { crewName: contact.name, crewPhone: contact.phone }
  if (trade && trade !== noTradeLabel) {
    patch.trade = trade
  } else if (!input.trade.trim() && contact.trades.length > 0) {
    patch.trade = contact.trades[0]
  }
  return patch
}

export function pastDay(isoDate: string, today: string): string {
  if (isoDate.slice(0, 4) === today.slice(0, 4)) {
    return formatDay(isoDate)
  }
  const [year, month, day] = isoDate.split('-').map(Number)
  return `${year}/${month}/${day}`
}

export function pastDayRange(startsOn: string, endsOn: string, today: string): string {
  return startsOn === endsOn ? pastDay(startsOn, today) : `${pastDay(startsOn, today)}～${pastDay(endsOn, today)}`
}

export function assignmentState(assignment: CrewContactAssignment, today: string): 'done' | 'scheduled' | 'unreported' {
  if (assignment.doneAt) {
    return 'done'
  }
  return assignment.endsOn >= today ? 'scheduled' : 'unreported'
}

function phoneDigits(phone: string): string {
  return phone.replace(/\D/g, '')
}

function crewNameText(name: string): string {
  return name.trim().split(/\s+/).join(' ')
}

export function missingFromDirectory(contacts: CrewContact[], input: Pick<CrewAssignmentInput, 'crewName' | 'crewPhone'>): boolean {
  const name = crewNameText(input.crewName)
  if (!name) {
    return false
  }
  const digits = phoneDigits(input.crewPhone)
  return !contacts.some((contact) => contactNames(contact).includes(name) || (digits.length >= 6 && phoneDigits(contact.phone) === digits))
}

export function contactFromAssignment(input: Pick<CrewAssignmentInput, 'crewName' | 'crewPhone' | 'trade'>): CrewContactInput {
  const trade = input.trade.trim()
  return { name: crewNameText(input.crewName), trades: trade ? [trade] : [], phone: input.crewPhone.trim(), lineId: '', note: '', aliases: [] }
}

const maxSuggestedTrades = 5

export function unlistedCrews(
  assignments: Pick<CrewAssignmentInput, 'crewName' | 'crewPhone' | 'trade'>[],
  contacts: CrewContact[],
  dismissed: string[],
): CrewContactInput[] {
  const skipped = new Set(dismissed)
  const found = new Map<string, CrewContactInput>()
  for (const assignment of assignments) {
    if (!missingFromDirectory(contacts, assignment)) {
      continue
    }
    const candidate = contactFromAssignment(assignment)
    if (skipped.has(candidate.name)) {
      continue
    }
    const known = found.get(candidate.name)
    if (!known) {
      found.set(candidate.name, candidate)
      continue
    }
    const trades = [...known.trades, ...candidate.trades.filter((trade) => !known.trades.includes(trade))].slice(0, maxSuggestedTrades)
    found.set(candidate.name, { ...known, trades, phone: known.phone || candidate.phone })
  }
  return [...found.values()]
}

export type PayeeOption = { value: string; label: string }

export function payeeOptions(contacts: CrewContact[], pastPayees: string[]): PayeeOption[] {
  const named = contacts.map((contact) => ({ value: contact.name, label: ['師傅通訊錄', contact.trades.join('、')].filter(Boolean).join('・') }))
  const aliased = contacts.flatMap((contact) => contact.aliases.map((alias) => ({ value: alias, label: `${contact.name}的別名` })))
  const directory = [...named, ...aliased]
  const listed = new Set(directory.map((option) => option.value))
  return [...directory, ...pastPayees.filter((payee) => !listed.has(payee)).map((payee) => ({ value: payee, label: '' }))]
}

export function payeeTrade(contacts: CrewContact[], payee: string, currentTrade: string): string | undefined {
  if (currentTrade.trim()) {
    return undefined
  }
  return contactForPayee(contacts, payee)?.trades[0]
}

export function crewStatementMessage(name: string, link: string): string {
  return [
    `${crewGreeting(name, '師傅您好')}，這是您的對帳單，列出各案應付、已付金額和付款日，之後付款會自動更新，隨時點開就能看：`,
    link,
    '有對不上的地方再跟我說，謝謝！',
  ].join('\n')
}

export function crewScheduleMessage(name: string, link: string): string {
  return [
    `${crewGreeting(name, '師傅您好')}，這是您在我這邊所有案子接下來的進場行程（日期、案名、地址），每筆都能點進該案的進場連結確認或回報。也可以在頁面上按「加到手機行事曆」，之後排程有變會自動更新：`,
    link,
    '有排不過來的再跟我說，謝謝！',
  ].join('\n')
}

export type PayeeMatch = { contact: CrewContact; payee: string }

const minMatchChars = 2

export function payeeContactMatch(contacts: CrewContact[], payee: string): PayeeMatch | undefined {
  const typed = payee.trim()
  if (Array.from(typed).length < minMatchChars || contactForPayee(contacts, typed)) {
    return undefined
  }
  const similar = contacts.filter((contact) =>
    contactNames(contact).some((name) => Array.from(name).length >= minMatchChars && (name.includes(typed) || typed.includes(name))),
  )
  return similar.length === 1 ? { contact: similar[0], payee: typed } : undefined
}
