import type { SettlementPaid, SettlementRecord } from '../api/types.ts'
import { unbrokenMoney } from './format.ts'

export type PaidStanding = { title: string; amount: number; settled: boolean; left: { label: string; amount: number }[] }

export function paidStanding(paid: SettlementPaid): PaidStanding {
  const left = [
    { label: '設計費尚餘', amount: paid.designDue ?? 0 },
    { label: '代墊款尚餘', amount: paid.advanceDue ?? 0 },
  ].filter(({ amount }) => amount > 0)
  if (paid.due > 0) {
    return { title: '尾款還剩', amount: paid.due, settled: false, left }
  }
  return { title: left.length > 0 ? '尾款已付清' : '已付清', amount: paid.total, settled: true, left }
}

export function signedDueNote(record: Pick<SettlementRecord, 'paid'>): string {
  if (!record.paid) {
    return ''
  }
  return record.paid.due > 0 ? `結算當時的金額，還剩 ${unbrokenMoney(record.paid.due)}` : '結算當時的金額，已付清'
}

export function stillOwed(record: Pick<SettlementRecord, 'paid' | 'settlement'>): number {
  return record.paid ? record.paid.due : record.settlement.dueNow
}
