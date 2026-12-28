import type { TradeTemplateRules } from './tradeTemplates.ts'
import { workStandardRules } from './workStandards.ts'

export const everyTradeLeaves = '每個工種'
export const lastOneLeaves = '最後離開的人'

export const leaveRules: TradeTemplateRules = {
  ...workStandardRules,
  maxLines: 5,
  unit: '項',
  linesName: '離開前要看的',
  noLines: '至少寫一項；不用看請刪除',
  groups: {
    [everyTradeLeaves]: '每一位師傅離開前都看這幾項。',
    [lastOneLeaves]: '還有別的師傅在的時候，只問最後離開的人。',
  },
}

export function leaveDeletedEffect(trade: string): string {
  if (trade === everyTradeLeaves) {
    return '之後只看各工種自己的項目；已經回覆的不會變。'
  }
  return trade === lastOneLeaves ? '之後不會問門鎖了沒；已經回覆的不會變。' : `之後「${trade}」離開前只看共用的項目；已經回覆的不會變。`
}
