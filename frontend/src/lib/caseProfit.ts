import type { CaseProfit, ProfitDrop, TradeProfit } from '../api/types.ts'
import { grossMargin, type Margin } from './expenses.ts'
import { formatMoney, unbrokenMoney } from './format.ts'
import { siteStage } from './items.ts'

export const untradedLabel = '未分工種'

export type ExpectedMargin = Margin & { atMost: boolean }

export function expectedMargin(revenue: number, cost: number, atMost: boolean): ExpectedMargin | null {
  return cost > 0 ? { ...grossMargin(revenue, cost), atMost } : null
}

export function marginFigure({ amount, percent }: Margin): string {
  return percent === null ? unbrokenMoney(amount) : `${unbrokenMoney(amount)}（${percent}%）`
}

export function tradeName(trade: string): string {
  return trade.trim() || untradedLabel
}

export function profitTrades({ trades }: CaseProfit): TradeProfit[] {
  return trades
    .filter((t) => t.quoted !== 0 || t.cost !== 0 || t.spent !== 0 || t.estimatedCost !== 0 || t.missingCost > 0 || t.unknown)
    .map((t) => ({ ...t, trade: tradeName(t.trade) }))
    .sort((a, b) => siteStage(a.trade) - siteStage(b.trade) || b.quoted - a.quoted || b.cost - a.cost || a.trade.localeCompare(b.trade))
}

export function unknownTradesText({ unknownTrades }: CaseProfit): string {
  return unknownTrades.length > 0 ? `至少少算 ${unknownTrades.length} 個工種的成本：${unknownTrades.map(tradeName).join('、')}` : ''
}

export function tradeMaterialsText({ materialsExcluded, materialsMissing, openOrders }: TradeProfit): string {
  const parts = [materialsExcluded ? '不含料' : '', openOrders > 0 ? `${openOrders} 筆訂料沒記金額` : '', openOrders > 0 && !materialsMissing ? '先照報價成本算' : '']
  return parts.filter(Boolean).join('，')
}

export function missingMaterialsText({ trades }: CaseProfit): string {
  const waiting = trades.filter((t) => !t.unknown && tradeMaterialsText(t))
  return waiting.length > 0 ? `材料費還沒記齊：${waiting.map((t) => `${tradeName(t.trade)}（${tradeMaterialsText(t)}）`).join('、')}` : ''
}

export function overBudgetText({ trades }: CaseProfit): string {
  const over = trades.filter((t) => t.over > 0)
  return over.length > 0 ? `${over.map((t) => tradeName(t.trade)).join('、')}超出預算 ${unbrokenMoney(over.reduce((sum, t) => sum + t.over, 0))}` : ''
}

export function committedCost({ spent, pendingClaims, agreedLeft }: TradeProfit): number {
  return spent + pendingClaims + agreedLeft
}

export function committedText({ spent, pendingClaims, agreedLeft }: TradeProfit): string {
  const parts: [string, number][] = [
    ['已記支出', spent],
    ['師傅請款待核對', pendingClaims],
    ['談好還沒請款', agreedLeft],
  ]
  return parts
    .filter(([, amount]) => amount > 0)
    .map(([label, amount]) => `${label} ${unbrokenMoney(amount)}`)
    .join('、')
}

export function quotedCostText({ estimatedCost, missingCost }: TradeProfit): string {
  if (missingCost > 0) {
    return estimatedCost > 0 ? `報價成本 ${unbrokenMoney(estimatedCost)}，另有 ${missingCost} 項沒填` : '報價沒填成本'
  }
  return estimatedCost !== 0 ? `報價成本 ${unbrokenMoney(estimatedCost)}` : '報價沒有這個工種'
}

export type SinceSigning = { signed: Margin; changes: number; costs: number; total: number }

export function sinceSigning({ signing, atMost, profit, changeProfit }: CaseProfit): SinceSigning | null {
  if (!signing || signing.missingCost > 0 || atMost) {
    return null
  }
  const total = profit - signing.profit
  return { signed: grossMargin(signing.revenue, signing.cost), changes: changeProfit, costs: total - changeProfit, total }
}

export function signingText(since: SinceSigning): string {
  const signed = `簽約時預估 ${marginFigure(since.signed)}`
  if (since.total === 0) {
    return `${signed}，現在一樣`
  }
  return `${signed}，現在${since.total > 0 ? '多' : '少'} ${unbrokenMoney(Math.abs(since.total))}`
}

export function profitLevelText({ level, targetPercent }: CaseProfit): string {
  if (level === '') {
    return ''
  }
  return level === 'loss' ? '照現在的成本會虧錢' : `低於目標 ${targetPercent}%`
}

export function profitDropText({ level, profit, revenue, targetPercent, atMost }: ProfitDrop): string {
  return level === 'loss' ? `照現在的成本${atMost ? '至少' : ''}會虧 ${formatMoney(-profit)}` : `預估毛利${atMost ? '最多' : ''}剩 ${grossMargin(revenue, revenue - profit).percent}%，低於目標 ${targetPercent}%`
}
