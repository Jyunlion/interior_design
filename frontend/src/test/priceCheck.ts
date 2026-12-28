import type { OpenQuotePrices, PriceCheck, RepricedLine } from '../api/priceCheck.ts'

export const repricedLine = (line: Partial<RepricedLine> = {}): RepricedLine => ({
  position: 0,
  trade: '泥作',
  name: '貼磚',
  unit: '坪',
  brandModel: '',
  space: '',
  quantityMilli: 10000,
  price: 5000,
  newPrice: 5500,
  ownPrice: false,
  cost: 3000,
  newCost: 3400,
  ownCost: false,
  ...line,
})

export const openQuote = (quote: Partial<OpenQuotePrices> = {}): OpenQuotePrices => ({
  quoteId: 1,
  caseId: 10,
  caseName: '陳宅',
  version: 2,
  status: 'draft',
  taxRate: 0,
  margin: { revenue: 100000, cost: 70000, missingCost: 0 },
  lines: [repricedLine()],
  ...quote,
})

export const priceCheck = (check: Partial<PriceCheck> = {}): PriceCheck => ({
  targetPercent: 20,
  items: [{ id: 1, trade: '泥作', name: '貼磚', unit: '坪', brandModel: '', oldPrice: 5000, newPrice: 5500, oldCost: 3000, newCost: 3400, clamped: false }],
  open: [],
  signed: [],
  ...check,
})
