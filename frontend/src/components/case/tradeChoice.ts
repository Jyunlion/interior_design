import { useState } from 'react'
import { sameTrade } from '../../lib/tradeKey.ts'

type Source = {
  trade: string
  suggested: string[]
  preselected?: string[]
  saved?: { trade: string; lines: string[] }
  locked?: string[]
}

export type TradeChoice = {
  options: string[]
  chosen: string[]
  toSave: string[] | undefined
  typed: string[] | null
  choose: (lines: string[]) => void
  reset: () => void
}

export function useTradeChoice({ trade, suggested, preselected = suggested, saved, locked = [] }: Source): TradeChoice {
  const [choice, setChoice] = useState<{ trade: string; lines: string[]; offered: string[] } | null>(null)
  const savedLines = saved?.lines ?? []
  const keepsSaved = saved !== undefined && (sameTrade(saved.trade, trade) || locked.length > 0)
  const own = choice && sameTrade(choice.trade, trade) ? choice : null
  const current = own?.lines ?? null
  const chosen = current ?? (keepsSaved ? savedLines : preselected)
  return {
    options: [...new Set([...(keepsSaved ? savedLines : []), ...suggested, ...(own?.offered ?? []), ...chosen])],
    chosen,
    toSave: current === null && (keepsSaved || (chosen.length === 0 && savedLines.length === 0)) ? undefined : chosen,
    typed: current,
    choose: (lines) => setChoice({ trade, lines, offered: [...new Set([...(own?.offered ?? []), ...chosen, ...lines])] }),
    reset: () => setChoice(null),
  }
}
