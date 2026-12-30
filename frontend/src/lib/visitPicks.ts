import type { Crew, CrewBookEntry, CrewBookVisit, CrewContact } from '../api/types.ts'
import { contactForPayee, crewOptions, knownTrades } from './crews.ts'
import { commonTrades } from './selectionTrades.ts'
import { sameTrade, tradeKey } from './tradeKey.ts'

function distinct(trades: string[], listed: string[] = []): string[] {
  const seen = new Set(listed.map(tradeKey))
  return trades.filter((trade) => {
    const key = tradeKey(trade)
    if (key === '' || seen.has(key)) {
      return false
    }
    seen.add(key)
    return true
  })
}

export type TradePicks = { needed: string[]; others: string[] }

export function tradePicks(inQuote: string[], visits: { trade: string }[], crews: Crew[]): TradePicks {
  const booked = visits.map(({ trade }) => trade)
  const needed = distinct(inQuote, booked)
  return { needed, others: distinct([...booked, ...knownTrades(crews), ...commonTrades], needed) }
}

export type CrewPick = { name: string; phone: string; inBook: boolean; memo: string; visits: CrewBookVisit[]; lastCase: string }

export function crewPicks(trade: string, crews: Crew[], contacts: CrewContact[], book: CrewBookEntry[]): CrewPick[] {
  const names = new Map(
    crewOptions(crews, trade)
      .filter((crew) => crew.name && sameTrade(crew.trade, trade))
      .sort((a, b) => b.lastSeen.localeCompare(a.lastSeen))
      .map((crew) => [crew.name, crew]),
  )
  return [...names.values()].map(({ name, phone }) => crewPickOf(name, phone, contacts, book))
}

export function crewPickOf(name: string, phone: string, contacts: CrewContact[], book: CrewBookEntry[]): CrewPick {
  const contact = contactForPayee(contacts, name)
  const entry = contact && book.find(({ contactId }) => contactId === contact.id)
  return { name, phone: contact?.phone || phone, inBook: contact !== undefined, memo: contact?.track?.lastMemo ?? '', visits: entry?.visits ?? [], lastCase: entry?.lastCase ?? '' }
}
