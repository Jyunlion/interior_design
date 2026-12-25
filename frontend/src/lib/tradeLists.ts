import { sameTrade } from './tradeKey.ts'

export type TradeLines = { trade: string; lines: string[] }

function splitTrades(trade: string): string[] {
  return trade
    .split(/[/、，,＋+&]/)
    .map((part) => part.trim())
    .filter(Boolean)
}

export function linesForTrade(lists: TradeLines[], trade: string, limit: number): string[] {
  const trades = splitTrades(trade)
  const matching = lists.filter((list) => splitTrades(list.trade).some((listed) => trades.some((wanted) => sameTrade(listed, wanted))))
  return [...new Set(matching.flatMap((list) => list.lines))].slice(0, limit)
}
