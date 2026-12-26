import { learnCostItem, learnCostsInput, unlearnCostsInput } from './pageInputs.ts'
import type { CaseProfit } from './types.ts'
import { request } from './request.ts'

export type LookbackState = 'over' | 'unquoted' | 'untraded' | 'even' | 'under' | 'incomplete' | 'unrecorded' | 'uncosted'

export type LookbackExpense = { id: number; spentOn: string; payee: string; note: string; amount: number }

export type CostChange = { id: number; name: string; unit: string; brandModel: string; caseCost: number; from: number; to: number }

export type LearnedTradeCosts = { trade: string; on: string; items: CostChange[] }

export type LookbackTrade = {
  trade: string
  state: LookbackState
  signedCost: number
  quotedCost: number
  quotedPrice: number
  missingCost: number
  spent: number
  gap: number
  recovered: number
  notRecorded: number
  materialsMissing: boolean
  expenses: LookbackExpense[]
  refusal: '' | 'too_far' | 'no_items' | 'up_to_date' | 'not_over'
  changes: CostChange[]
  learned: LearnedTradeCosts | null
}

export type CaseLookback = {
  caseName: string
  sample: boolean
  report: CaseProfit | null
  reading: '' | 'nothing' | 'few' | 'uncosted'
  quotedCost: number
  spent: number
  gap: number
  missingCost: number
  absorbed: number
  recovered: number
  saved: number
  unrecordedCost: number
  trades: LookbackTrade[]
  kept?: number
}

export type LearnCostItem = { id: number; from: number; to: number }

export type LearnCostsInput = { trade: string; items: LearnCostItem[] }

export type UnlearnCostsInput = { trade: string }

export const caseLookbackApi = {
  get: (caseId: number) => request<CaseLookback>('GET', `/cases/${caseId}/lookback`),
  learn: (caseId: number, input: LearnCostsInput) => request<CaseLookback>('POST', `/cases/${caseId}/lookback/learn`, learnCostsInput({ ...input, items: input.items.map(learnCostItem) })),
  unlearn: (caseId: number, input: UnlearnCostsInput) => request<CaseLookback>('POST', `/cases/${caseId}/lookback/unlearn`, unlearnCostsInput(input)),
}
