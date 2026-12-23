import type { CaseProfit, TradeProfit } from '../api/types.ts'

export function makeTrade(trade: string, parts: Partial<TradeProfit> = {}): TradeProfit {
  return { trade, quoted: 0, estimatedCost: 0, missingCost: 0, spent: 0, pendingClaims: 0, agreedLeft: 0, otherPayees: 0, openOrders: 0, cost: 0, over: 0, below: 0, unknown: false, ...parts }
}

export function makeProfit(parts: Partial<CaseProfit> = {}): CaseProfit {
  return { completed: false, revenue: 0, changeRevenue: 0, cost: 0, profit: 0, changeProfit: 0, unknownTrades: [], atMost: false, uncostedDeductions: 0, signing: null, trades: [], designFeeTotal: 0, targetPercent: 20, level: '', seenLevel: '', ...parts }
}
