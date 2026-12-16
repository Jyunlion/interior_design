export const BUSINESS_TAX_PERCENT = 5

export function businessTax(base: number, taxRate: number): number {
  const scaled = base * taxRate
  const rounded = Math.round(Math.abs(scaled) / 100)
  return scaled < 0 ? -rounded : rounded
}

export function quoteAmounts(subtotal: number, discount: number, taxRate: number) {
  const tax = businessTax(subtotal - discount, taxRate)
  return { subtotal, discount, tax, total: subtotal - discount + tax }
}
