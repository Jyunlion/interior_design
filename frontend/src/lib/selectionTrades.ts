import type { CrewAssignment, Selection } from '../api/types.ts'
import { sameTrade, tradeKey } from './tradeKey.ts'

export const commonTrades = ['泥作', '油漆', '木作', '水電', '系統櫃']

const tradeRules: { words: string[]; trades: string[] }[] = [
  { words: ['窗簾', '捲簾', '百葉'], trades: ['窗簾'] },
  { words: ['壁紙', '壁布'], trades: ['壁紙', '油漆'] },
  { words: ['檯面', '廚具'], trades: ['廚具', '系統櫃'] },
  { words: ['磚', '門檻', '填縫', '石材', '大理石', '馬賽克'], trades: ['泥作'] },
  { words: ['木地板', '超耐磨', '地板'], trades: ['地板', '木地板', '木作'] },
  { words: ['龍頭', '馬桶', '面盆', '臉盆', '花灑', '淋浴', '浴缸', '衛浴', '插座', '開關'], trades: ['水電', '衛浴'] },
  { words: ['水管', '給水', '排水', '迴路', '配線'], trades: ['水電'] },
  { words: ['燈'], trades: ['燈具', '水電'] },
  { words: ['漆', '塗料'], trades: ['油漆'] },
  { words: ['系統', '櫃', '五金', '把手', '鉸鏈', '滑軌', '門片'], trades: ['系統櫃', '木作'] },
  { words: ['木皮', '木紋', '美耐板', '天花', '線板'], trades: ['木作', '系統櫃'] },
  { words: ['鋁窗', '窗框'], trades: ['鋁窗'] },
  { words: ['玻璃', '鏡'], trades: ['玻璃'] },
  { words: ['冷氣', '空調'], trades: ['空調', '冷氣'] },
]

type Place = Pick<Selection, 'location' | 'item'>

export function openTrades(assignments: Pick<CrewAssignment, 'trade' | 'doneAt'>[]): string[] {
  return distinctTrades(assignments.filter((assignment) => !assignment.doneAt).map((assignment) => assignment.trade))
}

function distinctTrades(trades: string[]): string[] {
  const seen = new Map<string, string>()
  for (const trade of trades) {
    const key = tradeKey(trade ?? '')
    if (key && !seen.has(key)) {
      seen.set(key, trade.trim())
    }
  }
  return [...seen.values()]
}

export function guessTrade(item: string, scheduled: string[]): string {
  const rule = tradeRules.find(({ words }) => words.some((word) => item.includes(word)))
  if (!rule) {
    return ''
  }
  for (const trade of rule.trades) {
    const match = scheduled.find((candidate) => sameTrade(candidate, trade))
    if (match) {
      return match
    }
  }
  return rule.trades[0]
}

export function suggestedTrade({ location, item }: Place, selections: Pick<Selection, 'location' | 'item' | 'trade'>[], scheduled: string[]): string {
  const name = item.trim()
  if (!name) {
    return ''
  }
  const sameItem = selections.filter((selection) => selection.trade && selection.item === name)
  const known = sameItem.find((selection) => selection.location === location.trim()) ?? sameItem[0]
  return known ? known.trade : guessTrade(name, scheduled)
}

export function tradeChoices(scheduled: string[]): string[] {
  return distinctTrades([...scheduled, ...commonTrades])
}

export function missingTrades(selections: Selection[], scheduled: string[]): Map<number, string> {
  const missing = new Map<number, string>()
  for (const selection of selections) {
    if (selection.trade || selection.status === 'declined' || selection.status === 'rejected') {
      continue
    }
    const trade = suggestedTrade(selection, selections, scheduled)
    if (scheduled.some((candidate) => sameTrade(candidate, trade))) {
      missing.set(selection.id, trade)
    }
  }
  return missing
}
