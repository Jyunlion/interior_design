import { installmentTermsInput } from './pageInputs.ts'
import { request } from './request.ts'
import type { BillingTriggerKind, CashFlowItem, Payments, QuoteStatus } from './types.ts'

export type InstallmentTerms = { name: string; amount: number; percentMilli: number; kind: BillingTriggerKind; trade: string }

export type InstallmentTermsChange = { id: number; before: InstallmentTerms; after: InstallmentTerms }

export type InstallmentTermsInput = { changes: InstallmentTermsChange[] }

export type CashLow = { on: string; amount: number; before?: { number: number; name: string; on: string } }

export type CashGapSuggestion = { changes: (InstallmentTermsChange & { number: number })[]; lowest: CashLow }

export type CashGapReason = 'cost' | 'materials' | 'not_scheduled' | 'no_arrival_day' | 'no_pay_day' | 'visits_over' | 'start_on' | 'billing_day' | 'installments' | 'retention'

export type CashGapLeftOut = { reason: CashGapReason; names: string[]; amount?: number }

export type CaseCashGap = {
  today: string
  days: number
  quote: QuoteStatus | ''
  usualOrder: boolean
  opening: number
  items: CashFlowItem[]
  lowest: CashLow | null
  atLeast?: number
  missing: CashGapLeftOut[]
  leftOut: CashGapLeftOut[]
  suggestions: CashGapSuggestion[]
}

export const cashGapApi = {
  caseCashGap: (caseId: number) => request<CaseCashGap>('GET', `/cases/${caseId}/cash-gap`),
  changeInstallmentTerms: (caseId: number, input: InstallmentTermsInput) => request<Payments>('PUT', `/cases/${caseId}/installment-terms`, installmentTermsInput(input)),
}
