import { describe, expect, it } from 'vitest'
import cases from './tradeKey.cases.json'
import { sameTrade, tradeKey } from './tradeKey.ts'

describe('tradeKey', () => {
  it.each(cases.keys)('normalizes %j to %j like the Go domain.TradeKey', (input, key) => {
    expect(tradeKey(input)).toBe(key)
  })
})

describe('sameTrade', () => {
  it('matches every spelling with its key', () => {
    for (const [input, key] of cases.keys) {
      if (key !== '') {
        expect(sameTrade(input, key)).toBe(true)
      }
    }
  })

  it.each(cases.different)('keeps %j and %j apart', (a, b) => {
    expect(sameTrade(a, b)).toBe(false)
  })
})
