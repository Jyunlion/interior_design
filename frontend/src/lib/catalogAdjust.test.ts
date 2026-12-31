import { describe, expect, it } from 'vitest'
import type { CatalogPriceChange } from '../api/types.ts'
import { adjustEffect, adjustInput, adjustmentText, marginMove, undoneText } from './catalogAdjust.ts'

function change(oldPrice: number, newPrice: number, oldCost: number, newCost: number): CatalogPriceChange {
  return { id: oldPrice + oldCost, trade: '木作', name: '平釘天花板', unit: '坪', brandModel: '', oldPrice, newPrice, oldCost, newCost, clamped: false }
}

describe('what a library adjustment does to the margin', () => {
  it('averages the items that have both a price and a cost', () => {
    expect(marginMove([change(4000, 4000, 3000, 3200)])).toEqual({ before: 25, after: 20, items: 1 })
    expect(marginMove([change(4000, 4000, 3000, 3200), change(1000, 1000, 500, 550), change(900, 1000, 0, 0)])).toEqual({ before: 37.5, after: 32.5, items: 2 })
    expect(marginMove([change(900, 1000, 0, 0)])).toBeNull()
  })

  it.each([
    ['price', [change(4000, 4400, 3000, 3000)], '只改售價，成本維持原本的數字。毛利 25% → 31.8%，前提是廠商沒漲價。廠商也漲價的話，請選「廠商漲價」。', false],
    ['price', [change(4000, 4400, 0, 0)], '只改售價，成本維持原本的數字。1 項沒填成本，算不出毛利。廠商也漲價的話，請選「廠商漲價」。', false],
    ['cost', [change(4000, 4000, 3000, 3200)], '售價不變，毛利 25% → 20%，每賣一項都少賺。', true],
    ['cost', [change(4000, 4000, 3000, 2800)], '售價不變，毛利 25% → 30%。', false],
    ['cost', [change(4000, 4270, 3000, 3200)], '成本和售價一起調。毛利 25% → 25.1%。', false],
  ] as const)('%s %j', (purpose, changes, text, warning) => {
    expect(adjustEffect(purpose, [...changes])).toEqual({ text, warning })
  })

  it('says nothing before anything is picked', () => {
    expect(adjustEffect('cost', [])).toBeNull()
  })
})

describe('what is sent and said', () => {
  it('never moves the price when only the cost was chosen, and the other way round', () => {
    const rule = { mode: 'percent' as const, value: 8 }
    expect(adjustInput('cost', [], rule, 'percent', false, [{ ...change(4000, 4000, 3000, 3240), id: 1 }])).toEqual({ trades: [], mode: 'percent', value: 8, includeCost: true, keepPrice: true, keepMargin: false, itemIds: [1], seen: [{ id: 1, price: 4000, cost: 3000 }] })
    expect(adjustInput('cost', [], rule, 'percent', true)).toMatchObject({ includeCost: true, keepPrice: false, keepMargin: true, itemIds: null })
    expect(adjustInput('price', [], rule, 'percent', true)).toMatchObject({ includeCost: false, keepPrice: false, keepMargin: false })
  })

  it('names what the last adjustment moved and what the undo left alone', () => {
    expect(adjustmentText({ items: 3, prices: false, costs: true })).toBe('調了 3 項成本，售價沒有動')
    expect(adjustmentText({ items: 3, prices: true, costs: false })).toBe('調了 3 項售價，成本沒有動')
    expect(adjustmentText({ items: 3, prices: true, costs: true })).toBe('調了 3 項的成本和售價')
    expect(undoneText({ restored: [change(1, 1, 2, 1)], kept: ['甲', '乙', '丙', '丁'] })).toBe('已把 1 項改回調價前的數字。「甲」、「乙」、「丙」等 4 項之後改過或刪了，維持現在的樣子。')
    expect(undoneText({ restored: [], kept: ['甲'] })).toBe('沒有項目可以改回去。「甲」之後改過或刪了，維持現在的樣子。')
  })
})
