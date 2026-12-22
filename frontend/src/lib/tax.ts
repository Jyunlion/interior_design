export const BUSINESS_TAX_PERCENT = 5

export function businessTax(base: number, taxRate: number): number {
  const scaled = base * taxRate
  const rounded = Math.round(Math.abs(scaled) / 100)
  return scaled < 0 ? -rounded : rounded
}

export function quoteAmounts(subtotal: number, discount: number, taxRate: number, agreedDesignCredit = 0) {
  const designCredit = Math.max(Math.min(agreedDesignCredit, subtotal - discount), 0)
  const taxable = subtotal - discount - designCredit
  const tax = businessTax(taxable, taxRate)
  return { subtotal, discount, designCredit, tax, total: taxable + tax }
}
