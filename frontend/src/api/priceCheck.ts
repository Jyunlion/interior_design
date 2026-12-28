import { priceCheckInput, repriceQuotesInput } from './pageInputs.ts'
import type { CatalogPriceChange, PriceCheckInput, RepriceQuotesInput } from './types.ts'
import { request } from './request.ts'

export type RepricedLine = {
  position: number
  trade: string
  name: string
  unit: string
  brandModel: string
  space: string
  quantityMilli: number
  price: number
  newPrice: number
  ownPrice: boolean
  usualPrice?: number
  cost: number
  newCost: number
  ownCost: boolean
}

export type QuoteMarginFigures = { revenue: number; cost: number; missingCost: number }

export type OpenQuotePrices = {
  quoteId: number
  caseId: number
  caseName: string
  version: number
  status: 'draft' | 'sent'
  taxRate: number
  margin: QuoteMarginFigures
  lines: RepricedLine[]
}

export type SignedQuotePrices = { caseId: number; caseName: string; revenue: number; profit: number; profitAfter: number; atMost: boolean }

export type PriceCheck = { targetPercent: number; items: CatalogPriceChange[]; open: OpenQuotePrices[]; signed: SignedQuotePrices[] }

export type RepricedQuotes = { updated: number[]; skipped: number[] }

export const priceCheckApi = {
  check: (input: PriceCheckInput) => request<PriceCheck>('POST', '/catalog/price-check', priceCheckInput(input)),
  reprice: (input: RepriceQuotesInput) => request<RepricedQuotes>('POST', '/catalog/price-check/quotes', repriceQuotesInput(input)),
}
