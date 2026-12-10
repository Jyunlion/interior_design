import { describe, expect, it } from 'vitest'
import { amountInChinese } from './chineseAmount.ts'

describe('amountInChinese', () => {
  it.each([
    [0, '零元整'],
    [5, '伍元整'],
    [48000, '肆萬捌仟元整'],
    [123500, '壹拾貳萬參仟伍佰元整'],
    [160000, '壹拾陸萬元整'],
    [100005, '壹拾萬零伍元整'],
    [1005000, '壹佰萬伍仟元整'],
    [1050000, '壹佰零伍萬元整'],
    [1001050, '壹佰萬壹仟零伍拾元整'],
    [10000001, '壹仟萬零壹元整'],
    [100000000, '壹億元整'],
    [100000001, '壹億零壹元整'],
  ])('writes %i as %s', (amount, text) => {
    expect(amountInChinese(amount)).toBe(text)
  })

  it('refuses negative or fractional amounts', () => {
    expect(amountInChinese(-1)).toBe('')
    expect(amountInChinese(1.5)).toBe('')
  })
})
