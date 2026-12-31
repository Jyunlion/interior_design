import type { FeaturesInUse, AnnualSummary, PayeeAnnual, YearEndCheck, ReceivablesOverview, UninvoicedPayment, TaxPeriodReport, CashFlow, MonthlyReport, BankStatementMatch, ExpenseStatementMatch, CashBalance, CashBalanceInput, StudioCostInput, StudioCostMonthInput, StudioCosts } from './types.ts'
import { request } from './request.ts'
import { bankStatementInput, cashBalanceInput, studioCostInput, studioCostMonthInput } from './pageInputs.ts'

export const reportsApi = {
  featuresInUse: () => request<FeaturesInUse>('GET', '/features-in-use'),
  receivables: () => request<ReceivablesOverview>('GET', '/receivables'),
  uninvoicedPayments: (month: string) =>
    request<UninvoicedPayment[]>('GET', month ? `/uninvoiced-payments?month=${encodeURIComponent(month)}` : '/uninvoiced-payments'),
  monthlyReport: (month: string) => request<MonthlyReport>('GET', `/reports/monthly?month=${encodeURIComponent(month)}`),
  annualSummary: (year: string) => request<AnnualSummary>('GET', `/reports/annual?year=${encodeURIComponent(year)}`),
  payeeAnnual: (year: string) => request<PayeeAnnual>('GET', `/reports/payees?year=${encodeURIComponent(year)}`),
  yearEndCheck: (year: string) => request<YearEndCheck>('GET', `/reports/year-end?year=${encodeURIComponent(year)}`),
  taxPeriodReport: (period: string) => request<TaxPeriodReport>('GET', `/reports/tax-period?period=${encodeURIComponent(period)}`),
  cashFlow: (days: number) => request<CashFlow>('GET', `/cash-flow?days=${days}`),
  saveCashBalance: (input: CashBalanceInput) => request<CashBalance>('PUT', '/cash-balance', cashBalanceInput(input)),
  studioCosts: () => request<StudioCosts>('GET', '/studio-costs'),
  createStudioCost: (input: StudioCostInput) => request<StudioCosts>('POST', '/studio-costs', studioCostInput(input)),
  updateStudioCost: (id: number, input: StudioCostInput) => request<StudioCosts>('PUT', `/studio-costs/${id}`, studioCostInput(input)),
  deleteStudioCost: (id: number) => request<StudioCosts>('DELETE', `/studio-costs/${id}`),
  setStudioCostMonth: (id: number, month: string, input: StudioCostMonthInput) => request<StudioCosts>('PUT', `/studio-costs/${id}/months/${month}`, studioCostMonthInput(input)),
  matchBankStatement: (text: string) => request<BankStatementMatch>('POST', '/bank-statements/match', bankStatementInput({ text })),
  matchExpenseStatement: (text: string) => request<ExpenseStatementMatch>('POST', '/bank-statements/match-expenses', bankStatementInput({ text })),
}
