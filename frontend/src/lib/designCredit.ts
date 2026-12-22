import type { DesignAgreementInput, Quote } from '../api/types.ts'
import { formatMoney, parseMoney, parseQuantity } from './format.ts'
import type { DraftItem } from './items.ts'
import { quoteAmounts } from './tax.ts'

export function designCreditOf(terms: Pick<DesignAgreementInput, 'creditMode' | 'creditPercent' | 'creditAmount'>, fee: number): number {
  if (terms.creditMode === 'percent') {
    return Math.floor((fee * terms.creditPercent + 50) / 100)
  }
  return terms.creditMode === 'amount' ? terms.creditAmount : 0
}

export function agreedDesignCredit(quote: Pick<Quote, 'signedDesignFee'>): number {
  return quote.signedDesignFee?.credit ?? 0
}

export function designCreditStale(quote: Pick<Quote, 'status' | 'subtotal' | 'discount' | 'taxRate' | 'designCredit' | 'designCreditApplied' | 'signedDesignFee'>): boolean {
  if (quote.status !== 'draft' || !quote.designCreditApplied) {
    return false
  }
  return quoteAmounts(quote.subtotal, quote.discount, quote.taxRate ?? 0, agreedDesignCredit(quote)).designCredit !== (quote.designCredit ?? 0)
}

function isDesignFeeDeduction(item: DraftItem): boolean {
  return item.name.includes('設計費') && item.deduction && (parseQuantity(item.quantity) ?? 0) > 0
}

export function doubleCreditWarning(drafts: DraftItem[], discount: string, credit: number): string {
  if (credit <= 0) {
    return ''
  }
  const line = drafts.find(isDesignFeeDeduction)
  if (line) {
    return `項目裡已有減項「${line.name}」，確認設計費沒有折兩次。`
  }
  return parseMoney(discount) === credit ? `優惠折讓也填了 ${formatMoney(credit)}，確認設計費沒有折兩次。` : ''
}
