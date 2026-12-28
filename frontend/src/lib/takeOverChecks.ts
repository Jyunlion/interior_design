import type { TradeTemplateRules } from './tradeTemplates.ts'
import { workStandardRules } from './workStandards.ts'

export const takeOverRules: TradeTemplateRules = {
  ...workStandardRules,
  maxLines: 5,
  unit: '項',
  linesName: '接手前要看的',
  noLines: '至少寫一項；不用看請刪除這個工種',
}
