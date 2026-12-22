import { includesTrade } from './crewDrawings.ts'
import { parseTrades } from './crews.ts'
import { sameTrade } from './tradeKey.ts'

export type TradeTags = { picked: string[]; other: string }

export function tagsFrom(trades: string[] = []): TradeTags {
  return { picked: trades, other: '' }
}

export function tradesOf({ picked, other }: TradeTags): string[] {
  return [...picked, ...parseTrades(other)]
}

export function toggleTrade(trades: string[], trade: string): string[] {
  return includesTrade(trades, trade) ? trades.filter((picked) => !sameTrade(picked, trade)) : [...trades, trade]
}
