import { describe, expect, it } from 'vitest'
import type { CatalogItem } from '../api/types.ts'
import { catalogSuggestions } from './catalogSuggestions.ts'

function entry(id: number, trade: string, name: string): CatalogItem {
  return { id, trade, name, unit: '處', unitPrice: 1000, brandModel: '', unitCost: 0, useCount: 0 }
}

describe('catalogSuggestions', () => {
  const catalog = [
    entry(1, '弱電', '插座新增'),
    entry(2, '水電', '插座開關新增'),
    entry(3, '水電', '開關移位'),
    entry(4, '木作', '天花板'),
    entry(5, '水電', '插座移位'),
  ]

  it('needs at least two characters ignoring spaces', () => {
    expect(catalogSuggestions(catalog, '插', '')).toEqual([])
    expect(catalogSuggestions(catalog, ' 插 ', '')).toEqual([])
    expect(catalogSuggestions(catalog, '插座', '').map((item) => item.id)).toEqual([1, 2, 5])
  })

  it('puts the same trade first, then prefix before substring matches', () => {
    expect(catalogSuggestions(catalog, '插座', '水電').map((item) => item.id)).toEqual([2, 5, 1])
    expect(catalogSuggestions(catalog, '新增', '').map((item) => item.id)).toEqual([1, 2])
    expect(catalogSuggestions(catalog, '開關', '').map((item) => item.id)).toEqual([3, 2])
  })

  it('also suggests library names contained in a longer typed name', () => {
    expect(catalogSuggestions(catalog, '客廳天花板加高', '').map((item) => item.id)).toEqual([4])
  })

  it('returns at most five suggestions', () => {
    const many = Array.from({ length: 8 }, (_, index) => entry(index + 10, '油漆', `乳膠漆 ${index}`))
    expect(catalogSuggestions(many, '乳膠漆', '')).toHaveLength(5)
  })
})
