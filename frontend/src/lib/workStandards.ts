import type { CrewAssignment, WorkStandardListInput } from '../api/types.ts'
import { parseTradeLines, type TradeLinesDraft } from './tradeLists.ts'
import { sameTrade } from './tradeKey.ts'

export const maxStandards = 20
export const maxStandardLength = 60

export function parseWorkStandards(drafts: TradeLinesDraft[]): { lists: WorkStandardListInput[] } | { error: string } {
  return parseTradeLines(drafts, {
    maxLines: maxStandards,
    maxLength: maxStandardLength,
    noTrade: '施工要求請填工種',
    noLines: (trade) => `「${trade}」至少寫一條；沒有要求請刪除這個工種`,
    duplicated: (trade) => `「${trade}」和前面的工種重複，請寫在同一格`,
    isDuplicate: sameTrade,
  })
}

export function crewStandardsLine(assignment: Pick<CrewAssignment, 'standards'>): string {
  const count = assignment.standards?.length ?? 0
  return count > 0 ? `施工要求 ${count} 條在連結裡。` : ''
}
