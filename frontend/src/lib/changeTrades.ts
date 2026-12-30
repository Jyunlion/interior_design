import { isUntouchedBlank, type DraftItem } from './items.ts'
import { guessTrade, tradeChoices } from './selectionTrades.ts'
import { tradeKey } from './tradeKey.ts'

export type TradeOffer = { suggested: string; others: string[] }

export function untradedItems(drafts: DraftItem[]): DraftItem[] {
  return drafts.filter((draft) => !isUntouchedBlank(draft) && !draft.trade.trim())
}

function tradeNamedIn(text: string, trades: string[]): string {
  return trades.find((trade) => text.includes(trade) || text.includes(tradeKey(trade))) ?? ''
}

export function tradeOffer({ name }: Pick<DraftItem, 'name'>, title: string, scheduled: string[]): TradeOffer {
  const suggested = tradeNamedIn(name, scheduled) || guessTrade(name, scheduled) || tradeNamedIn(title, scheduled) || guessTrade(title, scheduled)
  return { suggested, others: tradeChoices(scheduled).filter((trade) => trade !== suggested) }
}
