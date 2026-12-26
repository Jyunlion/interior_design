import { describe, expect, it } from 'vitest'
import { spokenNumber } from './spokenAmount.ts'

describe('spokenNumber', () => {
  it.each([
    ['1,200', 1200], ['１２００', 1200], ['1.2萬', 12_000], ['一萬二', 12_000], ['1萬2', 12_000], ['一萬二千', 12_000], ['兩萬', 20_000], ['三千五', 3500], ['3千5', 3500], ['三百五', 350],
    ['十二', 12], ['二十', 20], ['一萬零五百', 10_500], ['1萬5000', 15_000], ['1萬200', 10_200], ['12萬5', 125_000], ['二十三萬五', 235_000], ['3.5k', 3500], ['壹萬貳仟', 12_000], ['一萬二千五百', 12_500], ['2.5', 2.5], ['一百零五', 105],
  ])('reads %s as %d', (text, value) => {
    expect(spokenNumber(text)).toBe(value)
  })

  it.each(['', '萬', '三五', '插座', '百葉', '1,20'])('does not guess %s', (text) => {
    expect(spokenNumber(text)).toBeNull()
  })
})
