import { describe, expect, it } from 'vitest'
import { bankText, readAccount, readBank, spacedAccount, suggestedBanks } from './banks.ts'

describe('readBank', () => {
  it('knows a bank by its code, name or everyday short name', () => {
    expect(readBank('822')).toEqual({ code: '822', name: '中國信託' })
    expect(readBank('８２２')).toMatchObject({ code: '822' })
    expect(readBank('中信')).toMatchObject({ code: '822' })
    expect(readBank('北富銀')).toMatchObject({ code: '012' })
  })

  it('keeps the name typed after a code it does not list', () => {
    expect(readBank('600 農金資訊')).toEqual({ code: '600', name: '農金資訊' })
    expect(readBank('600')).toEqual({ code: '600', name: '' })
  })

  it('does not guess when several banks fit or the text is a whole account number', () => {
    expect(readBank('台')).toBeNull()
    expect(readBank('')).toBeNull()
    expect(readBank('8221234')).toBeNull()
  })
})

it('offers the most used banks before anything is typed and narrows while typing', () => {
  expect(suggestedBanks('').map(bankText)).toEqual(['822 中國信託', '700 郵局', '013 國泰世華', '808 玉山銀行'])
  expect(suggestedBanks('國泰').map(({ code }) => code)).toEqual(['013'])
})

it('shows a long account in fours', () => {
  expect(spacedAccount('901540123456')).toBe('9015 4012 3456')
  expect(spacedAccount('0001234567890123')).toBe('0001 2345 6789 0123')
})

describe('readAccount', () => {
  it('stores digits only', () => {
    expect(readAccount({ bank: '中信', accountNo: '9015-4012 3456', holder: ' 王大明 ' })).toEqual({ account: { bankCode: '822', bankName: '中國信託', accountNo: '901540123456', holder: '王大明' } })
  })

  it('names the field that is wrong', () => {
    expect(readAccount({ bank: '', accountNo: '123456', holder: '' })).toMatchObject({ field: 'bank', error: expect.stringContaining('請填銀行') })
    expect(readAccount({ bank: '某某農會', accountNo: '123456', holder: '' })).toMatchObject({ field: 'bank', error: expect.stringContaining('找不到') })
    expect(readAccount({ bank: '822', accountNo: '12345', holder: '' })).toMatchObject({ field: 'accountNo' })
    expect(readAccount({ bank: '822', accountNo: '12345a', holder: '' })).toMatchObject({ field: 'accountNo' })
  })
})
