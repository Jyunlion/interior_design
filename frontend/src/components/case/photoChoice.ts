import { useState } from 'react'
import type { CrewPhotoItem, PhotoList } from '../../api/types.ts'
import { suggestedPhotoNames } from '../../lib/photoLists.ts'
import { sameTrade } from '../../lib/tradeKey.ts'

type Source = {
  lists: PhotoList[]
  listedElsewhere: string[]
  trade: string
  saved?: { trade: string; items: CrewPhotoItem[] }
}

export type PhotoChoice = {
  options: string[]
  chosen: string[]
  locked: string[]
  toSave: string[] | undefined
  choose: (names: string[]) => void
  reset: () => void
}

export function usePhotoChoice({ lists, listedElsewhere, trade, saved }: Source): PhotoChoice {
  const [choice, setChoice] = useState<{ trade: string; names: string[] } | null>(null)
  const suggested = suggestedPhotoNames(lists, trade)
  const savedNames = (saved?.items ?? []).map((item) => item.name)
  const locked = (saved?.items ?? []).filter((item) => item.photoIds.length > 0).map((item) => item.name)
  const keepsSaved = saved !== undefined && (sameTrade(saved.trade, trade) || locked.length > 0)
  const current = choice && sameTrade(choice.trade, trade) ? choice.names : null
  const initial = keepsSaved ? savedNames : suggested.filter((name) => !listedElsewhere.includes(name))
  const chosen = current ?? initial
  return {
    options: [...new Set([...(keepsSaved ? savedNames : []), ...suggested, ...chosen])],
    chosen,
    locked,
    toSave: current === null && (keepsSaved || (chosen.length === 0 && savedNames.length === 0)) ? undefined : chosen,
    choose: (names) => setChoice({ trade, names }),
    reset: () => setChoice(null),
  }
}
