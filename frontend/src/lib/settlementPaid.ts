import type { Settlement, SettlementRecord } from '../api/types.ts'
import { unbrokenMoney } from './format.ts'
import { afterRefunds } from './settlement.ts'

type PaidRecord = Pick<SettlementRecord, 'settlement' | 'refundedTotal'> & { paid: NonNullable<SettlementRecord['paid']> }

export type PaidStanding = { title: string; amount: number; settled: boolean; before: number; left: { label: string; amount: number }[] }

export function paidStanding({ settlement, refundedTotal = 0, paid }: PaidRecord): PaidStanding {
  const before = settlement.paidTotal + settlement.designPaidTotal + (settlement.advancePaidTotal ?? 0) - refundedTotal
  const left = [
    { label: '設計費尚餘', amount: paid.designDue ?? 0 },
    { label: '代墊款尚餘', amount: paid.advanceDue ?? 0 },
  ].filter(({ amount }) => amount > 0)
  if (paid.due > 0) {
    return { title: '尾款還剩', amount: paid.due, settled: false, before, left }
  }
  return { title: left.length > 0 ? '尾款已付清' : '已付清', amount: before + paid.total, settled: true, before, left }
}

export function settlementAsPaid({ settlement, paid }: PaidRecord): Settlement {
  const retentionHeld = paid.retentionHeld ?? 0
  return {
    ...settlement,
    paidTotal: settlement.contractTotal - (settlement.waivedTotal ?? 0) - retentionHeld - paid.due,
    retentionHeld,
    dueNow: paid.due,
    designBalance: paid.designDue ?? 0,
    advanceBalance: paid.advanceDue ?? 0,
  }
}

export function signedDueNote(record: Pick<SettlementRecord, 'paid'>): string {
  if (!record.paid) {
    return ''
  }
  return record.paid.due > 0 ? `結算當時的金額，還剩 ${unbrokenMoney(record.paid.due)}` : '結算當時的金額，已付清'
}

export function stillOwed(record: Pick<SettlementRecord, 'paid' | 'settlement' | 'refundedTotal'>): number {
  return record.paid ? record.paid.due : afterRefunds(record.settlement, record.refundedTotal ?? 0).dueNow
}
