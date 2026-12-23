import { describe, expect, it } from 'vitest'
import { cabinetSizeRules } from './cabinets.ts'
import { outletHeightRule } from './outlets.ts'
import { readSize } from './sizeCheck.ts'

describe('sizes on the cabinet and outlet lists', () => {
  it.each([
    ['1800', cabinetSizeRules.width, 180],
    ['600', cabinetSizeRules.width, 60],
    ['1.8', cabinetSizeRules.width, 180],
    ['350', cabinetSizeRules.depth, 35],
    ['2400', cabinetSizeRules.height, 240],
    ['1100', outletHeightRule, 110],
    ['300', outletHeightRule, 30],
    ['1.1', outletHeightRule, 110],
  ])('asks whether %s means fewer zeros', (typed, rule, suggestion) => {
    expect(readSize(typed, rule)).toMatchObject({ suggestion, doubt: `是不是 ${suggestion} 公分？` })
  })

  it.each([
    ['120', cabinetSizeRules.width],
    ['4', cabinetSizeRules.depth],
    ['400', cabinetSizeRules.width],
    ['0', outletHeightRule],
    ['240', outletHeightRule],
  ])('takes %s without a question', (typed, rule) => {
    expect(readSize(typed, rule)).toEqual({ cm: Number(typed) })
  })

  it('refuses only what the list cannot keep', () => {
    expect(readSize('1800', cabinetSizeRules.width).unusable).toBe(false)
    expect(readSize('60.5', cabinetSizeRules.width)).toEqual({ cm: 60.5, unusable: true, suggestion: 61, doubt: '這裡只收整數公分' })
    expect(readSize('約 60', cabinetSizeRules.width)).toMatchObject({ cm: null, unusable: true })
    expect(readSize('', cabinetSizeRules.width)).toEqual({ cm: null })
  })
})
