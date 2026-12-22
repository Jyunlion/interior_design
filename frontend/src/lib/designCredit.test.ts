import { describe, expect, it } from 'vitest'
import type { DesignCreditMode, Quote } from '../api/types.ts'
import table from './designCredit.cases.json'
import { designCreditOf, designCreditStale, doubleCreditWarning } from './designCredit.ts'
import { blankItem } from './items.ts'
import { quoteAmounts } from './tax.ts'

describe('design credit amounts', () => {
  it.each(table.cases)('$name', (row) => {
    const agreed = designCreditOf({ creditMode: row.mode as DesignCreditMode, creditPercent: row.percent, creditAmount: row.amount }, row.fee)
    expect(agreed).toBe(row.agreed)
    expect(quoteAmounts(row.subtotal, row.discount, row.taxRate, agreed)).toEqual({ subtotal: row.subtotal, discount: row.discount, designCredit: row.credit, tax: row.tax, total: row.total })
  })
})

describe('designCreditStale', () => {
  const quote: Pick<Quote, 'status' | 'subtotal' | 'discount' | 'designCredit' | 'designCreditApplied' | 'signedDesignFee'> = {
    status: 'draft', subtotal: 500000, discount: 0, designCredit: 50000, designCreditApplied: true,
    signedDesignFee: { agreementId: 1, version: 1, total: 100000, unpaid: 0, credit: 50000 },
  }

  it('notices a draft saved under an older agreement', () => {
    expect(designCreditStale(quote)).toBe(false)
    const replaced = { agreementId: 2, version: 2, total: 100000, unpaid: 0, credit: 20000 }
    expect(designCreditStale({ ...quote, signedDesignFee: replaced })).toBe(true)
    expect(designCreditStale({ ...quote, status: 'confirmed', signedDesignFee: replaced })).toBe(false)
    expect(designCreditStale({ ...quote, designCreditApplied: false, designCredit: 0, signedDesignFee: replaced })).toBe(false)
  })
})

describe('doubleCreditWarning', () => {
  it('points at a discount or a deduction that looks like the same credit', () => {
    expect(doubleCreditWarning([], '50000', 50000)).toBe('優惠折讓也填了 NT$ 50,000，確認設計費沒有折兩次。')
    expect(doubleCreditWarning([{ ...blankItem(), name: '設計費折抵', quantity: '1', deduction: true }], '', 50000)).toContain('減項「設計費折抵」')
    expect(doubleCreditWarning([{ ...blankItem(), name: '設計費', quantity: '1' }], '3000', 50000)).toBe('')
    expect(doubleCreditWarning([], '', 0)).toBe('')
  })
})
