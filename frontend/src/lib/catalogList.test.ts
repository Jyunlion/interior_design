import { describe, expect, it } from 'vitest'
import type { CatalogItem } from '../api/types.ts'
import { catalogGroups, recentlyUsed, searchCatalog } from './catalogList.ts'

const item = (id: number, trade: string, name: string, more: Partial<CatalogItem> = {}): CatalogItem => ({ id, trade, name, unit: '式', unitPrice: 100, brandModel: '', unitCost: 0, useCount: 0, ...more })

describe('catalogList', () => {
  it('groups spellings of one trade together in site order, items without a trade last', () => {
    const groups = catalogGroups([item(1, '', '運費'), item(2, '油漆工程', '批土'), item(3, '水電', '迴路'), item(4, '油漆', '面漆')])
    expect(groups.map(({ trade, items }) => [trade, items.map(({ id }) => id)])).toEqual([
      ['水電', [3]],
      ['油漆工程', [2, 4]],
      ['沒填工種', [1]],
    ])
  })

  it('finds every word in any field, whatever the case or width', () => {
    const items = [item(1, '油漆', '面漆', { brandModel: 'Dulux A920' }), item(2, '油漆', '批土')]
    expect(searchCatalog(items, ' 油漆　ａ920 ').map(({ id }) => id)).toEqual([1])
    expect(searchCatalog(items, '')).toHaveLength(2)
  })

  it('puts the exact name first', () => {
    expect(searchCatalog([item(1, '木作', '平釘天花板'), item(2, '木作', '天花板')], '天花板').map(({ id }) => id)).toEqual([2, 1])
  })

  it('lists only used items, the latest first', () => {
    const items = [item(1, '', 'a', { lastUsedAt: '2026-12-01T00:00:00Z' }), item(2, '', 'b'), item(3, '', 'c', { lastUsedAt: '2026-12-01T00:00:00.5Z' })]
    expect(recentlyUsed(items, 5).map(({ id }) => id)).toEqual([3, 1])
    expect(recentlyUsed(items, 1)).toHaveLength(1)
  })
})
