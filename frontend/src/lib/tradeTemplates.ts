import type { TradeLines } from './tradeLists.ts'

export type TradeTemplate = TradeLines & { example: boolean }

export type TradeTemplateRules = {
  maxTrades: number
  maxLines: number
  maxLength: number
  unit: string
  linesName: string
  noLines: string
  duplicated: (trade: string) => string
  groups?: Record<string, string>
  sameTrade: (listed: string, trade: string) => boolean
}

export type TemplateProblem = { at: 'trade' | 'lines'; message: string }

export type Entry = { key: number; text: string }

export function writtenLines(texts: string[]): string[] {
  return [...new Set(texts.map((text) => text.trim()).filter(Boolean))]
}

export function tooLongBy(text: string, rules: Pick<TradeTemplateRules, 'maxLength'>): number {
  return Math.max(0, text.trim().length - rules.maxLength)
}

export function templateProblem({ trade, lines }: TradeLines, otherTrades: string[], rules: TradeTemplateRules): TemplateProblem | null {
  if (!trade) {
    return { at: 'trade', message: '請填工種' }
  }
  if (otherTrades.some((other) => rules.sameTrade(other, trade))) {
    return { at: 'trade', message: rules.duplicated(trade) }
  }
  if (lines.length === 0) {
    return { at: 'lines', message: rules.noLines }
  }
  if (lines.length > rules.maxLines) {
    return { at: 'lines', message: `最多 ${rules.maxLines} ${rules.unit}，請刪掉 ${lines.length - rules.maxLines} ${rules.unit}` }
  }
  if (lines.some((line) => tooLongBy(line, rules) > 0)) {
    return { at: 'lines', message: `每一${rules.unit}最多 ${rules.maxLength} 字，標紅的請寫短一點` }
  }
  return null
}

export type SplitText = { texts: string[]; active: number; caret: number }

export function splitTyped(value: string, caret: number): SplitText {
  const before = value.slice(0, caret)
  const typedIn = before.split('\n').length - 1
  const kept = value
    .split('\n')
    .map((text, index) => ({ text: text.replace(/\r$/, ''), index }))
    .filter(({ text, index }) => index === typedIn || text.trim())
  return { texts: kept.map(({ text }) => text), active: kept.findIndex(({ index }) => index === typedIn), caret: before.length - before.lastIndexOf('\n') - 1 }
}

export function moved<T>(items: T[], index: number, step: -1 | 1): T[] {
  return items.toSpliced(index, 1).toSpliced(index + step, 0, items[index])
}
