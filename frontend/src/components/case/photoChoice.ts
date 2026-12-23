import type { CrewPhotoItem, PhotoList } from '../../api/types.ts'
import { suggestedPhotoNames } from '../../lib/photoLists.ts'
import { type TradeChoice, useTradeChoice } from './tradeChoice.ts'

type Source = {
  lists: PhotoList[]
  listedElsewhere: string[]
  trade: string
  saved?: { trade: string; items: CrewPhotoItem[] }
}

export type PhotoChoice = TradeChoice & { locked: string[] }

export function usePhotoChoice({ lists, listedElsewhere, trade, saved }: Source): PhotoChoice {
  const suggested = suggestedPhotoNames(lists, trade)
  const locked = (saved?.items ?? []).filter((item) => item.photoIds.length > 0).map((item) => item.name)
  const choice = useTradeChoice({
    trade,
    suggested,
    preselected: suggested.filter((name) => !listedElsewhere.includes(name)),
    saved: saved && { trade: saved.trade, lines: saved.items.map((item) => item.name) },
    locked,
  })
  return { ...choice, locked }
}
