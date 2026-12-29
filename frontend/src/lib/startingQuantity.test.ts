import { describe, expect, it } from 'vitest'
import type { Measurement } from '../api/types.ts'
import { quantitySource, startingQuantity } from './startingQuantity.ts'

const room = (name: string, lengthCm: number, widthCm: number, heightCm = 0): Measurement => ({ name, lengthCm, widthCm, heightCm, openings: [], note: '' }) as unknown as Measurement
const wholeCase = { areaPing: 28, spaces: [] }
const ping = (name: string) => ({ name, unit: '坪' })

describe('startingQuantity', () => {
  it('carries the case area only into floor and ceiling work', () => {
    for (const name of ['地坪整平', '天花板乳膠漆', '地面保護工程']) {
      expect(startingQuantity(ping(name), wholeCase)).toBe('28')
    }
    expect(startingQuantity(ping('超耐磨木地板'), { areaPing: 32.5, spaces: [] })).toBe('32.5')
  })

  it('leaves measured units blank when nobody knows the amount', () => {
    for (const name of ['壁面乳膠漆', '地坪磁磚打除', '隔間牆拆除', '舊天花板拆除', '砌磚牆', '浴室地壁磁磚', '浴室防水', '陽台地坪防水', '批土打磨']) {
      expect(startingQuantity(ping(name), wholeCase)).toBe('')
    }
    expect(startingQuantity(ping('平釘天花板'), { areaPing: 0, spaces: [] })).toBe('')
    expect(startingQuantity({ name: '踢腳板', unit: '尺' }, wholeCase)).toBe('')
    expect(startingQuantity({ name: '強化玻璃', unit: '才' }, wholeCase)).toBe('')
  })

  it('keeps one for lump sums and counted things', () => {
    expect(startingQuantity({ name: '全室配電', unit: '式' }, wholeCase)).toBe('1')
    expect(startingQuantity({ name: '室內門', unit: '樘' }, wholeCase)).toBe('1')
  })

  it('uses the measured rooms instead of the whole case', () => {
    const spaces = [room('客廳', 500, 400), room('主臥', 400, 330)]
    const all = startingQuantity(ping('平釘天花板'), { areaPing: 28, spaces })
    const bedroom = startingQuantity(ping('平釘天花板'), { areaPing: 28, spaces, space: '主臥' })
    expect(Number(all)).toBeLessThan(28)
    expect(Number(bedroom)).toBeGreaterThan(0)
    expect(Number(bedroom)).toBeLessThan(Number(all))
    expect(startingQuantity(ping('壁面乳膠漆'), { areaPing: 28, spaces })).toBe('')
    expect(startingQuantity(ping('平釘天花板'), { areaPing: 28, spaces, space: '書房' })).toBe('')
  })
})

describe('quantitySource', () => {
  it('names where a carried number came from until it is changed', () => {
    const ceiling = { ...ping('平釘天花板'), quantity: '28', space: '' }
    expect(quantitySource(ceiling, wholeCase)).toBe('整案坪數')
    expect(quantitySource({ ...ceiling, quantity: '8' }, wholeCase)).toBe('')
    expect(quantitySource({ ...ceiling, unit: '式' }, wholeCase)).toBe('')
    expect(quantitySource({ ...ceiling, quantity: '' }, wholeCase)).toBe('')
    const spaces = [room('客廳', 500, 400)]
    expect(quantitySource({ ...ceiling, quantity: startingQuantity(ping('平釘天花板'), { areaPing: 28, spaces }) }, { areaPing: 28, spaces })).toBe('照丈量')
  })
})
