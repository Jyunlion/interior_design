import { describe, expect, it } from 'vitest'
import { commonUnits, quickUnits } from './units.ts'

describe('quickUnits', () => {
  it('starts with the common renovation units', () => {
    expect(quickUnits([]).slice(0, 3)).toEqual(['式', '坪', '才'])
    expect(commonUnits.length).toBeLessThanOrEqual(10)
  })

  it('adds up to four other catalog units, most used first, without duplicates', () => {
    const catalog = [
      { unit: '坪', useCount: 50 },
      { unit: '只', useCount: 1 },
      { unit: ' 口 ', useCount: 4 },
      { unit: '只', useCount: 6 },
      { unit: '盞', useCount: 0 },
      { unit: '捲', useCount: 2 },
      { unit: '支', useCount: 0 },
      { unit: '', useCount: 9 },
    ]
    expect(quickUnits(catalog).slice(commonUnits.length)).toEqual(['只', '口', '捲', '盞'])
  })
})
