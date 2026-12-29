import { describe, expect, it } from 'vitest'
import type { CatalogItem } from '../api/types.ts'
import { blankItem, type DraftItem } from './items.ts'
import { applyCatalogMatch, defaultUnitCandidates, defaultUnitMatches } from './defaultUnit.ts'

function entry(id: number, name: string, unit: string, extra: Partial<CatalogItem> = {}): CatalogItem {
  return { id, trade: '水電', name, unit, unitPrice: 1200, brandModel: '', unitCost: 0, useCount: 0, ...extra }
}

function draft(name: string, patch: Partial<DraftItem> = {}): DraftItem {
  return { ...blankItem(), name, unitPrice: '5000', ...patch }
}

describe('defaultUnitMatches', () => {
  const catalog = [entry(1, '插座新增', '處'), entry(2, '拆除工程', '式'), entry(3, '天花板', '坪', { trade: '木作' })]

  it('flags items left on 式 whose best library match uses another unit', () => {
    const items = [draft('插座新增'), draft('拆除工程'), draft('客廳天花板加高'), draft('插座新增', { unit: '處' }), draft('冷氣排水')]
    const matches = defaultUnitMatches(items, catalog)
    expect(matches.map((match) => [match.item.key, match.match.id])).toEqual([
      [items[0].key, 1],
      [items[2].key, 3],
    ])
  })

  it('ignores short names and treats spaced units as 式', () => {
    expect(defaultUnitMatches([draft('插')], [entry(1, '插', '處')])).toEqual([])
    expect(defaultUnitMatches([draft('插座', { unit: ' 式 ' })], catalog)).toHaveLength(1)
  })

  it('skips the item when the best match itself is 式', () => {
    const items = [draft('拆除', { trade: '拆除' })]
    expect(defaultUnitMatches(items, [entry(4, '拆除浴室', '坪'), entry(5, '拆除工程', '式', { trade: '拆除' })])).toEqual([])
  })

  it('lists candidate names once for searching', () => {
    expect(defaultUnitCandidates([draft('插座新增'), draft(' 插座新增 '), draft('天花'), draft('地板', { unit: '坪' }), draft('')])).toEqual(['插座新增', '天花'])
  })
})

describe('applyCatalogMatch', () => {
  it('fills unit, price, cost and spec but keeps the typed name and trade', () => {
    const item = draft('主臥插座新增', { trade: '弱電', note: '靠床頭' })
    const applied = applyCatalogMatch(item, entry(1, '插座新增', '處', { unitPrice: 1500, unitCost: 900, brandModel: 'Panasonic' }), { areaPing: 0, spaces: [] })
    expect(applied).toEqual({ ...item, unit: '處', unitPrice: '1500', unitCost: '900', brandModel: 'Panasonic' })
  })

  it('keeps a changed quantity and existing values the library leaves empty', () => {
    const item = draft('插座新增', { trade: '', quantity: '4', brandModel: '國際牌', unitCost: '800' })
    const applied = applyCatalogMatch(item, entry(1, '插座新增', '處', { unitPrice: 0 }), { areaPing: 0, spaces: [] })
    expect(applied).toEqual({ ...item, trade: '水電', unit: '處', unitPrice: '5000', unitCost: '800', brandModel: '國際牌', quantity: '4' })
  })

  it('uses the case area for area units when quantity is untouched', () => {
    const applied = applyCatalogMatch(draft('天花板'), entry(3, '天花板', '坪', { trade: '木作' }), { areaPing: 30, spaces: [] })
    expect(applied.quantity).toBe('30')
    expect(applied.unit).toBe('坪')
  })

  it('asks for the quantity of wall work instead of leaving one ping', () => {
    expect(applyCatalogMatch(draft('壁面乳膠漆'), entry(3, '壁面乳膠漆', '坪', { trade: '油漆' }), { areaPing: 30, spaces: [] }).quantity).toBe('')
  })
})
