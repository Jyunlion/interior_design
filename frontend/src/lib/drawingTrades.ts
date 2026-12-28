import type { CaseDocument } from '../api/types.ts'
import { includesTrade } from './crewDrawings.ts'
import { parseTrades } from './crews.ts'
import { sameTrade, tradeKey } from './tradeKey.ts'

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

const mostTrades = 5

const tradesInNames: [RegExp, string[]][] = [
  [/水電|插座|開關|燈|照明|迴路|弱電|配電|電氣|給水|給排水|排水|管線/, ['水電']],
  [/空調|冷氣/, ['空調', '冷氣']],
  [/拆除|打除/, ['拆除']],
  [/泥作|磚|砌|防水|石材/, ['泥作']],
  [/木作|天花|格柵/, ['木作']],
  [/系統|櫃/, ['系統櫃', '木作']],
  [/廚具|檯面/, ['廚具', '系統櫃']],
  [/油漆|塗料|塗裝/, ['油漆']],
  [/地板/, ['木地板', '地板', '木作']],
  [/窗簾|捲簾/, ['窗簾']],
  [/鋁窗|門窗/, ['鋁窗']],
  [/玻璃/, ['玻璃']],
]

export function guessDrawingTrades(name: string, scheduled: string[]): string[] {
  const title = name.normalize('NFKC')
  const booked = (trade: string) => scheduled.find((candidate) => sameTrade(candidate, trade))
  const named = scheduled.filter((trade) => tradeKey(trade).length > 1 && title.includes(tradeKey(trade)))
  const meant = tradesInNames.filter(([words]) => words.test(title)).map(([, trades]) => trades.map(booked).find(Boolean) ?? trades[0])
  return [...meant, ...named].reduce<string[]>((found, trade) => (includesTrade(found, trade) ? found : [...found, trade]), []).slice(0, mostTrades)
}

export const revisionTradesOf = ({ trades = [], revisionTrades = [] }: Pick<CaseDocument, 'trades' | 'revisionTrades'>) => (trades.length > 0 ? trades : revisionTrades)
