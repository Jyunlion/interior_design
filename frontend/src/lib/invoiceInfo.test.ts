import { describe, expect, it } from 'vitest'
import { invoiceCopyText, invoiceInfoError, invoiceInfoSummary, normalizeInvoiceInfo, sameInvoiceInfo, splitTaxIncluded, validBusinessId, validMobileBarcode } from './invoiceInfo.ts'

describe('validBusinessId', () => {
  it('accepts sums divisible by 5 and the 7th-digit-7 case', () => {
    expect(validBusinessId('22099131')).toBe(true)
    expect(validBusinessId('04595257')).toBe(true)
    expect(validBusinessId('00000005')).toBe(true)
    expect(validBusinessId('10458575')).toBe(true)
    expect(validBusinessId('10458574')).toBe(true)
    expect(validBusinessId('10458573')).toBe(false)
    expect(validBusinessId('22099132')).toBe(false)
    expect(validBusinessId('2209913')).toBe(false)
    expect(validBusinessId('2209913A')).toBe(false)
  })
})

describe('validMobileBarcode', () => {
  it('needs a slash and 7 allowed characters', () => {
    expect(validMobileBarcode('/ABC1234')).toBe(true)
    expect(validMobileBarcode('/A.+-123')).toBe(true)
    expect(validMobileBarcode('/abc1234')).toBe(false)
    expect(validMobileBarcode('/ABC123')).toBe(false)
  })
})

describe('invoice info form', () => {
  it('normalizes by buyer type and reports the first problem', () => {
    expect(normalizeInvoiceInfo({ buyerType: 'personal', buyerName: ' 王 ', taxId: '22099131', carrier: ' /abc1234 ' })).toEqual({ buyerType: 'personal', buyerName: '王', taxId: '', carrier: '/ABC1234' })
    expect(normalizeInvoiceInfo({ buyerType: '', buyerName: '王', taxId: '', carrier: '' }).buyerName).toBe('')
    expect(invoiceInfoError({ buyerType: 'company', buyerName: '', taxId: '22099131', carrier: '' })).toBe('請填寫發票抬頭')
    expect(invoiceInfoError({ buyerType: 'company', buyerName: '木與光', taxId: '12345678', carrier: '' })).toContain('統一編號')
    expect(invoiceInfoError({ buyerType: 'personal', buyerName: '', taxId: '', carrier: 'ABC1234' })).toContain('載具')
    expect(invoiceInfoError({ buyerType: 'personal', buyerName: '', taxId: '', carrier: '' })).toBe('')
    expect(sameInvoiceInfo({ buyerType: 'company', buyerName: ' A ', taxId: '22099131', carrier: 'x' }, { buyerType: 'company', buyerName: 'A', taxId: '22099131', carrier: '' })).toBe(true)
  })

  it('summarizes for the designer and the client', () => {
    expect(invoiceInfoSummary({ buyerType: 'company', buyerName: '木與光股份有限公司', taxId: '22099131', carrier: '' })).toBe('公司・木與光股份有限公司・統編 22099131')
    expect(invoiceInfoSummary({ buyerType: 'personal', buyerName: '', taxId: '', carrier: '/ABC1234' }, '王小明')).toBe('個人・王小明・載具 /ABC1234')
  })
})

describe('invoiceCopyText', () => {
  it('splits a tax-included amount without losing a dollar', () => {
    expect(splitTaxIncluded(105000)).toEqual({ net: 100000, tax: 5000 })
    expect(splitTaxIncluded(1000)).toEqual({ net: 952, tax: 48 })
    expect(splitTaxIncluded(10)).toEqual({ net: 10, tax: 0 })
  })

  it('writes the company invoice details', () => {
    expect(
      invoiceCopyText({ info: { buyerType: 'company', buyerName: 'XX股份有限公司', taxId: '22099131', carrier: '' }, clientName: '王小明', kind: 'construction', name: '第 2 期', amount: 105000 }),
    ).toBe('買受人：XX股份有限公司\n統一編號：22099131\n品名：室內裝修工程款（第 2 期）\n金額（含稅）：NT$ 105,000\n銷售額：100,000\n稅額：5,000')
  })

  it('writes the personal buyer with the carrier, or flags missing info', () => {
    expect(invoiceCopyText({ info: { buyerType: 'personal', buyerName: '', taxId: '', carrier: '/ABC1234' }, clientName: '王小明', kind: 'design', name: '設計訂金', amount: 21000 })).toBe(
      '買受人：王小明\n載具：/ABC1234\n品名：室內設計費（設計訂金）\n金額（含稅）：NT$ 21,000\n銷售額：20,000\n稅額：1,000',
    )
    expect(invoiceCopyText({ info: null, clientName: '王小明', kind: 'advance', name: '', amount: 1050 }).split('\n').slice(0, 2)).toEqual(['買受人：王小明（未填發票資訊）', '品名：代墊款'])
  })
})
