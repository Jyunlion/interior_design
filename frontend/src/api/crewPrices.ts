import type { CaseCrewPrices, CrewPriceAskInput, CrewPricePasteInput, CrewPriceQuantity, CrewPriceSeen } from './types.ts'
import { request } from './request.ts'
import { crewPriceAskInput, crewPriceCrewsInput, crewPricePasteInput, crewPriceQuantitiesInput, crewPriceSeenInput, crewPriceUseInput } from './pageInputs.ts'

export const crewPricesApi = {
  list: (caseId: number) => request<CaseCrewPrices>('GET', `/cases/${caseId}/crew-prices`),
  ask: (caseId: number, input: CrewPriceAskInput) => request<CaseCrewPrices>('POST', `/cases/${caseId}/crew-prices`, crewPriceAskInput(input)),
  paste: (caseId: number, input: CrewPricePasteInput) => request<CaseCrewPrices>('POST', `/cases/${caseId}/crew-prices/paste`, crewPricePasteInput(input)),
  markSeen: (caseId: number, quotes: CrewPriceSeen[]) => request<CaseCrewPrices>('POST', `/cases/${caseId}/crew-prices/seen`, crewPriceSeenInput({ quotes })),
  askMore: (requestId: number, crewContactIds: number[]) => request<CaseCrewPrices>('POST', `/crew-price-requests/${requestId}/crews`, crewPriceCrewsInput({ crewContactIds })),
  updateQuantities: (requestId: number, lines: CrewPriceQuantity[]) => request<CaseCrewPrices>('PUT', `/crew-price-requests/${requestId}/quantities`, crewPriceQuantitiesInput({ lines })),
  remove: (requestId: number) => request<CaseCrewPrices>('DELETE', `/crew-price-requests/${requestId}`),
  use: (quoteId: number, revision: number, used: boolean) => request<CaseCrewPrices>('POST', `/crew-price-quotes/${quoteId}/use`, crewPriceUseInput({ revision, used })),
  renewLink: (quoteId: number) => request<CaseCrewPrices>('POST', `/crew-price-quotes/${quoteId}/link`),
}
