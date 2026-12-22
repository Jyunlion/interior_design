import { sameTrade } from './tradeKey.ts'

export type TradeLines = { trade: string; lines: string[] }

export type TradeLinesDraft = { trade: string; text: string }

export type TradeLinesRules = {
  maxLines: number
  maxLength: number
  noTrade: string
  noLines: (trade: string) => string
  duplicated: (trade: string) => string
  isDuplicate: (listed: string, trade: string) => boolean
}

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

export function tradeLinesDrafts(lists: TradeLines[]): TradeLinesDraft[] {
  return lists.map((list) => ({ trade: list.trade, text: list.lines.join('\n') }))
}

export function parseTradeLines(drafts: TradeLinesDraft[], rules: TradeLinesRules): { lists: TradeLines[] } | { error: string } {
  const lists: TradeLines[] = []
  for (const draft of drafts) {
    const trade = draft.trade.trim()
    const lines = [...new Set(draft.text.split('\n').map((line) => line.trim()).filter(Boolean))]
    if (!trade && lines.length === 0) {
      continue
    }
    if (!trade) {
      return { error: rules.noTrade }
    }
    if (lines.length === 0) {
      return { error: rules.noLines(trade) }
    }
    if (lines.length > rules.maxLines) {
      return { error: `「${trade}」最多 ${rules.maxLines} 項` }
    }
    if (lines.some((line) => line.length > rules.maxLength)) {
      return { error: `「${trade}」每一項請在 ${rules.maxLength} 字以內` }
    }
    if (lists.some((list) => rules.isDuplicate(list.trade, trade))) {
      return { error: rules.duplicated(trade) }
    }
    lists.push({ trade, lines })
  }
  return { lists }
}
