import type { CaseDocument, CrewDrawingNames } from '../api/types.ts'
import { sameTrade } from './tradeKey.ts'

const namedDrawings = 3

export const previewTypes = ['image/jpeg', 'image/png', 'image/webp']

export function includesTrade(trades: string[], trade: string): boolean {
  return trades.some((candidate) => sameTrade(candidate, trade))
}

export type CrewDrawings = { own: CaseDocument[]; untagged: CaseDocument[]; others: CaseDocument[] }

export function drawingsForCrew(drawings: CaseDocument[], trade: string): CrewDrawings {
  const groups: CrewDrawings = { own: [], untagged: [], others: [] }
  for (const drawing of drawings) {
    const trades = drawing.trades ?? []
    if (trades.length === 0) {
      groups.untagged.push(drawing)
    } else if (includesTrade(trades, trade)) {
      groups.own.push(drawing)
    } else {
      groups.others.push(drawing)
    }
  }
  return groups
}

export function mentionsDrawings({ drawings = [], hasDrawings = false }: CrewDrawingNames): boolean {
  return hasDrawings || drawings.length > 0
}

export function crewDrawingLine(titles: string[]): string {
  if (titles.length === 0) {
    return ''
  }
  const more = titles.length > namedDrawings ? `等 ${titles.length} 份` : ''
  return `施工圖請先看：${titles.slice(0, namedDrawings).join('、')}${more}`
}
