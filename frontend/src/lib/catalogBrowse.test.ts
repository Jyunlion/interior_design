import { describe, expect, it } from 'vitest'
import type { CatalogItem } from '../api/types.ts'
import { recentAndUsual, searchCatalog } from './catalogBrowse.ts'

const listed = (id: number, name: string, lastUsedAt?: string): CatalogItem => ({ id, trade: id % 2 ? '木作' : '水電', name, unit: '式', unitPrice: 100, brandModel: '', unitCost: 0, useCount: 0, lastUsedAt }) as CatalogItem

describe('catalog browsing', () => {
  it('puts the six used last first and never lists one twice', () => {
    const catalog = [listed(1, '沒用過'), ...Array.from({ length: 8 }, (_, index) => listed(index + 2, `用過${index + 1}`, `2026-12-0${index + 1}T00:00:00Z`))]
    const { recent, usual } = recentAndUsual(catalog)
    expect(recent.map(({ name }) => name)).toEqual(['用過8', '用過7', '用過6', '用過5', '用過4', '用過3'])
    expect(usual.map(({ name }) => name)).toEqual(['沒用過', '用過1', '用過2'])
  })

  it('puts the exact name first', () => {
    expect(searchCatalog([listed(1, '平釘天花板'), listed(3, '天花板')], '天花板').map(({ name }) => name)).toEqual(['天花板', '平釘天花板'])
  })

  it('searches trade and name', () => {
    const catalog = [listed(1, '天花板'), listed(2, '插座')]
    expect(searchCatalog(catalog, '水電').map(({ name }) => name)).toEqual(['插座'])
    expect(searchCatalog(catalog, '天花').map(({ name }) => name)).toEqual(['天花板'])
  })
})
