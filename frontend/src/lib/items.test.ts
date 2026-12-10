import { describe, expect, it } from 'vitest'
import { blankItem, draftAmount, duplicateItem, fromCatalog, groupByTrade, isOrderedByTrade, orderByTrade, sectionNumber, toDraftItems, tradeHeading, toLineItems } from './items.ts'

describe('items', () => {
  it('converts drafts to line items with deductions as negative quantities', () => {
    const draft = { ...blankItem('木作'), name: '取消書櫃', quantity: '2', unitPrice: '15000', deduction: true }
    const { items, error } = toLineItems([draft])
    expect(error).toBe('')
    expect(items[0].quantityMilli).toBe(-2000)
    expect(draftAmount(draft)).toBe(-30000)
  })

  it('reports the first invalid item', () => {
    const ok = { ...blankItem(), name: '油漆', unitPrice: '1200' }
    const bad = { ...blankItem(), name: '天花板', quantity: '0', unitPrice: '3800' }
    expect(toLineItems([ok, bad]).error).toBe('第 2 項：數量要大於 0，最多三位小數')
  })

  it('restores deduction flag from saved items', () => {
    const [draft] = toDraftItems([
      { trade: '木作', name: '取消書櫃', unit: '式', quantityMilli: -1000, unitPrice: 30000, brandModel: '', note: '' },
    ])
    expect(draft.deduction).toBe(true)
    expect(draft.quantity).toBe('1')
  })

  it('duplicates an item with a new key', () => {
    const original = { ...blankItem('木作'), name: '系統櫃', unitPrice: '7800' }
    const copy = duplicateItem(original)
    expect(copy).toEqual({ ...original, key: copy.key })
    expect(copy.key).not.toBe(original.key)
  })
})

describe('groupByTrade', () => {
  const line = (trade: string, amount: number) => ({ trade, amount })

  it('keeps the first-seen trade order and sums each trade', () => {
    const groups = groupByTrade([line('拆除', 100), line('木作', 300), line('拆除', 50), line(' ', 10)])
    expect(groups.map((g) => [g.trade, g.subtotal, g.items.length])).toEqual([
      ['拆除', 150, 2],
      ['木作', 300, 1],
      ['其他', 10, 1],
    ])
  })

  it('numbers sections the way Taiwanese quotes do', () => {
    expect([0, 1, 9, 10, 11, 19, 20].map((i) => sectionNumber(i))).toEqual(['一', '二', '十', '十一', '十二', '二十', '21'])
  })

  it('does not repeat 工程 in headings', () => {
    expect(tradeHeading('木作')).toBe('木作工程')
    expect(tradeHeading('拆除工程')).toBe('拆除工程')
  })

  it('reorders items so each trade is together, keeping order within a trade', () => {
    const items = [{ trade: '拆除', n: 1 }, { trade: '木作', n: 2 }, { trade: '拆除', n: 3 }, { trade: '', n: 4 }]
    expect(orderByTrade(items).map((i) => i.n)).toEqual([1, 3, 2, 4])
    expect(isOrderedByTrade(items)).toBe(false)
    expect(isOrderedByTrade(orderByTrade(items))).toBe(true)
  })

  it('starts per-ping catalog items at the case area', () => {
    const catalogItem = { id: 1, trade: '油漆', name: '乳膠漆', unit: '坪', unitPrice: 1200, brandModel: '', useCount: 1 }
    expect(fromCatalog(catalogItem, 32.5).quantity).toBe('32.5')
    expect(fromCatalog(catalogItem).quantity).toBe('1')
    expect(fromCatalog({ ...catalogItem, unit: '式' }, 32.5).quantity).toBe('1')
  })
})
