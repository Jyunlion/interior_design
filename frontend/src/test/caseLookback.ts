import type { CaseLookback, LookbackTrade } from '../api/caseLookback.ts'
import { makeProfit } from './caseProfit.ts'

export function makeLookbackTrade(parts: Partial<LookbackTrade> = {}): LookbackTrade {
  return {
    trade: '泥作',
    state: 'even',
    signedCost: 0,
    quotedCost: 0,
    quotedPrice: 0,
    missingCost: 0,
    spent: 0,
    gap: 0,
    recovered: 0,
    notRecorded: 0,
    materialsMissing: false,
    expenses: [],
    refusal: 'not_over',
    changes: [],
    learned: null,
    ...parts,
  }
}

export function makeLookback(parts: Partial<CaseLookback> = {}): CaseLookback {
  return {
    caseName: '信義區老屋翻新',
    sample: false,
    report: makeProfit({ completed: true, revenue: 700000, cost: 526000, profit: 174000, designFeeTotal: 0 }),
    reading: '',
    quotedCost: 500000,
    spent: 526000,
    gap: 0,
    missingCost: 0,
    absorbed: 0,
    recovered: 0,
    saved: 0,
    unrecordedCost: 0,
    trades: [],
    ...parts,
  }
}
