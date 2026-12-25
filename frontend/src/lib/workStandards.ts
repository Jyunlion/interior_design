import type { CrewAssignment } from '../api/types.ts'
import { sameTrade } from './tradeKey.ts'
import type { TradeTemplateRules } from './tradeTemplates.ts'

export const maxStandards = 20
export const maxStandardLength = 60

export const workStandardRules: TradeTemplateRules = {
  maxTrades: 30,
  maxLines: maxStandards,
  maxLength: maxStandardLength,
  unit: '條',
  linesName: '施工要求',
  noLines: '至少寫一條；沒有要求請刪除這個工種',
  duplicated: (trade) => `「${trade}」和已經有的工種重複，請加在那一列`,
  sameTrade,
}

export function crewStandardsLine(assignment: Pick<CrewAssignment, 'standards'>): string {
  const count = assignment.standards?.length ?? 0
  return count > 0 ? `施工要求 ${count} 條在連結裡。` : ''
}
