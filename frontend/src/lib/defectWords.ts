import type { PunchItem } from '../api/types.ts'
import { guessTrade, tradeChoices } from './selectionTrades.ts'
import { sameTrade } from './tradeKey.ts'

const commonWords = ['刮傷', '縫隙', '漏漆', '不平', '沒清乾淨', '裂縫', '色差', '歪了', '缺角', '鬆動', '漏水', '空心']

const wordsOfTrades: { trade: string; words: string[] }[] = [
  { trade: '油漆', words: ['漏漆', '色差', '裂縫', '不平', '刷痕', '沾到漆'] },
  { trade: '泥作', words: ['空心', '填縫不滿', '缺角', '不平', '積水', '沒清乾淨'] },
  { trade: '木作', words: ['縫隙', '釘孔', '翹起來', '刮傷', '不平', '異音'] },
  { trade: '系統櫃', words: ['刮傷', '縫隙', '門片歪', '關不緊', '抽屜卡', '缺角'] },
  { trade: '水電', words: ['面板歪', '沒電', '漏水', '鬆動', '排水慢', '異音'] },
  { trade: '清潔', words: ['沒清乾淨', '殘膠', '沾到漆', '水痕'] },
  { trade: '鋁窗', words: ['關不緊', '漏水', '刮傷', '矽利康沒打好', '異音'] },
  { trade: '木地板', words: ['翹起來', '縫隙', '刮傷', '異音', '色差'] },
  { trade: '玻璃', words: ['刮傷', '鬆動', '缺角', '矽利康沒打好', '漏水'] },
  { trade: '冷氣', words: ['漏水', '異音', '不冷', '歪了'] },
]

const usualTrades: Record<string, string[]> = {
  刮傷: ['系統櫃', '木作', '木地板'],
  縫隙: ['木作', '系統櫃', '油漆'],
  不平: ['油漆', '泥作', '木作'],
  沒清乾淨: ['清潔'],
  裂縫: ['油漆', '泥作'],
  色差: ['油漆'],
  歪了: ['水電', '系統櫃'],
  缺角: ['泥作', '系統櫃'],
  鬆動: ['水電', '系統櫃'],
  漏水: ['水電'],
  空心: ['泥作'],
}

export const recheckWords = ['還是一樣', '只改一半', '更明顯了', '沒清乾淨']

export function wordsFor(trade: string, picked: string[] = []): string[] {
  const words = wordsOfTrades.find((known) => sameTrade(known.trade, trade))?.words ?? commonWords
  return [...picked.filter((word) => !words.includes(word)), ...words]
}

export function walkTrades(crews: { trade: string }[], items: Pick<PunchItem, 'trade'>[]): string[] {
  return tradeChoices([...crews, ...items].map(({ trade }) => trade))
}

export function describeDefect(words: string[], typed: string): string {
  return [...words, typed.trim()].filter(Boolean).join('、')
}

export function guessDefectTrade(words: string[], typed: string, items: Pick<PunchItem, 'id' | 'description' | 'trade'>[], trades: string[]): string {
  const named = guessTrade(describeDefect(words, typed), trades)
  if (named) {
    return named
  }
  const word = words[0] ?? ''
  if (!word) {
    return ''
  }
  const before = items.filter(({ description, trade }) => trade.trim() !== '' && description.split('、').includes(word)).sort((a, b) => b.id - a.id)[0]
  if (before) {
    return before.trade.trim()
  }
  const usual = usualTrades[word] ?? wordsOfTrades.filter((known) => known.words.includes(word)).map(({ trade }) => trade)
  return usual.map((trade) => trades.find((known) => sameTrade(known, trade))).find(Boolean) ?? usual[0] ?? ''
}
