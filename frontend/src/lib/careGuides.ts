import type { TradeTemplateRules } from './tradeTemplates.ts'

export const careGuideRules: TradeTemplateRules = {
  maxTrades: 20,
  maxLines: 8,
  maxLength: 80,
  unit: '點',
  linesName: '保養須知',
  noLines: '至少寫一點；不用提醒請刪除這個工種',
  duplicated: (trade) => `「${trade}」已經有了，請加在那一列`,
  sameTrade: (listed, trade) => listed === trade,
}
