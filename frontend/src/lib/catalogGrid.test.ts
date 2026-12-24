import { describe, expect, it } from 'vitest'
import type { CatalogItem } from '../api/types.ts'
import { catalogDraftOf, catalogRows, readCatalogDraft } from './catalogGrid.ts'

const item = (id: number, rest: Partial<CatalogItem> = {}): CatalogItem => ({ id, trade: '木作', name: `項目 ${id}`, unit: '坪', unitPrice: 1000, brandModel: '', unitCost: 0, useCount: 0, ...rest })

describe('a catalog row typed in place', () => {
  it('shows an unpriced item as an empty price and reads it back as zero', () => {
    const draft = catalogDraftOf(item(1, { unitPrice: 0 }))
    expect(draft).toMatchObject({ unitPrice: '', unitCost: '' })
    expect(readCatalogDraft(draft)).toEqual({ input: { trade: '木作', name: '項目 1', brandModel: '', unit: '坪', unitCost: 0, unitPrice: 0 } })
  })

  it('reads a price with separators and trims the words', () => {
    expect(readCatalogDraft({ ...catalogDraftOf(item(1)), name: ' 平釘天花板 ', unitPrice: '3,800' })).toMatchObject({ input: { name: '平釘天花板', unitPrice: 3800 } })
  })

  it.each([
    [{ name: ' ' }, 'name'],
    [{ unit: '' }, 'unit'],
    [{ unitPrice: '12x' }, 'unitPrice'],
    [{ unitPrice: '-5' }, 'unitPrice'],
    [{ unitCost: '1.5' }, 'unitCost'],
  ])('names the field that is wrong in %o', (typed, field) => {
    expect(readCatalogDraft({ ...catalogDraftOf(item(1)), ...typed })).toMatchObject({ problem: { field } })
  })
})

describe('the rows of a view', () => {
  const items = [item(1), item(2, { trade: '油漆', unitPrice: 0 }), item(3, { trade: '油漆', lastUsedAt: '2026-12-01T00:00:00Z', useCount: 1 })]
  const ids = (...args: Parameters<typeof catalogRows>) => catalogRows(...args).map(({ id }) => id)

  it('filters by trade, by missing price, by use and by words', () => {
    expect(ids(items, 'all', '').sort()).toEqual([1, 2, 3])
    expect(ids(items, { trade: '油漆' }, '').sort()).toEqual([2, 3])
    expect(ids(items, 'unpriced', '')).toEqual([2])
    expect(ids(items, 'recent', '')).toEqual([3])
    expect(ids(items, 'all', '項目 1')).toEqual([1])
  })

  it('keeps a row that is not saved yet in sight whatever the view', () => {
    expect(ids(items, 'unpriced', '', [1])).toEqual([1, 2])
    expect(ids(items, 'all', '項目 1', [1])).toEqual([1])
  })
})
