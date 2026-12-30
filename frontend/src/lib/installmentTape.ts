import type { ShareInstallments, ShareMoneyLine } from '../api/types.ts'
import { outstanding, stillDue } from './moneyLineState.ts'

export type StageSpan = { from: number; width: number }

export type StageState = 'billed' | 'ready' | 'later'

export type TapeStage = StageSpan & { id: number; number: number; paid: number; reported?: number; state: StageState }

export function stageSpans(amounts: number[], total = 0): StageSpan[] {
  const scale = Math.max(total, amounts.reduce((sum, amount) => sum + amount, 0))
  if (scale <= 0) {
    return []
  }
  let before = 0
  return amounts.map((amount) => {
    const from = (before / scale) * 100
    before += amount
    return { from, width: (amount / scale) * 100 }
  })
}

function isBilled({ status }: ShareMoneyLine): boolean {
  return status !== 'pending' && status !== 'paid'
}

function percentOf(part: number, amount: number): number {
  return amount > 0 ? (part / amount) * 100 : 0
}

export function clientTapeStages(lines: ShareMoneyLine[]): TapeStage[] {
  return stageSpans(lines.map(({ amount }) => amount)).map((span, index) => {
    const line = lines[index]
    const settled = line.status === 'paid'
    const paid = settled ? 100 : percentOf(Math.min(line.paidAmount ?? 0, line.amount), line.amount)
    const reported = isBilled(line) ? percentOf(outstanding(line) - stillDue(line), line.amount) : 0
    return { ...span, id: index, number: index + 1, paid, reported, state: isBilled(line) ? 'billed' : 'later' }
  })
}

export type InstallmentTotals = { paid: number; reported: number; due: number; later: number }

export function installmentTotals(plan: ShareInstallments): InstallmentTotals {
  const reported = plan.lines.filter(isBilled).reduce((sum, line) => sum + outstanding(line) - stillDue(line), 0)
  return { paid: plan.paid, reported, due: Math.max(plan.thisTime - reported, 0), later: plan.after }
}
