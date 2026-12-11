import type { SiteLogPhrase } from '../api/types.ts'

export type PhraseGroup = {
  trade: string
  phrases: SiteLogPhrase[]
}

export const otherTradeLabel = '其他'

export function tradeLabel(trade: string): string {
  return trade || otherTradeLabel
}

export function groupPhrases(phrases: SiteLogPhrase[]): PhraseGroup[] {
  const groups: PhraseGroup[] = []
  for (const phrase of phrases) {
    const group = groups.find((candidate) => candidate.trade === phrase.trade)
    if (group) {
      group.phrases.push(phrase)
    } else {
      groups.push({ trade: phrase.trade, phrases: [phrase] })
    }
  }
  return groups
}

export function pickTrade(groups: PhraseGroup[], current: string | null, preferred: string[]): string | null {
  if (current !== null && groups.some((group) => group.trade === current)) {
    return current
  }
  const scheduled = preferred.find((trade) => groups.some((group) => group.trade === trade))
  return scheduled ?? groups[0]?.trade ?? null
}

export function appendPhrase(summary: string, phrase: string): string {
  const trimmed = summary.trimEnd()
  if (!trimmed) {
    return phrase
  }
  return trimmed.endsWith('：') ? `${trimmed}${phrase}` : `${trimmed}\n${phrase}`
}
