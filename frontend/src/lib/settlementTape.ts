import type { ClientRefund, Settlement } from '../api/types.ts'
import { afterRefunds, refundedTotal } from './settlement.ts'

export type SettlementPart = { key: 'contract' | 'added' | 'deducted' | 'received' | 'waived' | 'held' | 'refunded'; label: string; amount: number }

export type TapePiece = { key: SettlementPart['key'] | 'due' | 'overpaid'; percent: number }

export function settlementParts(settlement: Settlement, refunds: Pick<ClientRefund, 'amount'>[]): SettlementPart[] {
  const parts: SettlementPart[] = [
    { key: 'contract', label: '工程合約', amount: settlement.quote.total },
    { key: 'added', label: '＋追加', amount: settlement.addedTotal },
    { key: 'deducted', label: '－追減', amount: -settlement.deductedTotal },
    { key: 'received', label: '－已收', amount: settlement.paidTotal },
    { key: 'waived', label: '－折讓', amount: settlement.waivedTotal ?? 0 },
    { key: 'held', label: '－保留款，之後再結', amount: afterRefunds(settlement, refundedTotal(refunds)).retentionHeld },
    { key: 'refunded', label: '＋已退款', amount: refundedTotal(refunds) },
  ]
  return parts.filter(({ key, amount }) => key === 'contract' || key === 'received' || amount !== 0)
}

export function settlementTape(settlement: Settlement): { whole: TapePiece[]; split: TapePiece[] } {
  const { quote, addedTotal, deductedTotal, paidTotal, waivedTotal = 0, retentionHeld, dueNow } = settlement
  const overpaid = Math.max(-dueNow, 0)
  const scale = Math.max(quote.total + addedTotal + overpaid, 1)
  const pieces = (sizes: [TapePiece['key'], number][]) => sizes.filter(([, size]) => size > 0).map(([key, size]) => ({ key, percent: (size / scale) * 100 }))
  return {
    whole: pieces([
      ['contract', quote.total],
      ['added', addedTotal],
    ]),
    split: pieces([
      ['deducted', -deductedTotal],
      ['received', paidTotal - overpaid],
      ['waived', waivedTotal],
      ['held', retentionHeld],
      ['due', dueNow],
      ['overpaid', overpaid],
    ]),
  }
}
