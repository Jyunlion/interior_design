import { describe, expect, it } from 'vitest'
import { blankItem, draftAmount, draftMargin, duplicateItem, fromCatalog, followsSiteOrder, insertInSiteOrder, itemProblem, isUnpriced, orderByTrade, toDraftItems, toLineItems, unpricedItems, unpricedMessage } from './items.ts'
import { groupByTrade, sectionNumber, tradeHeading } from './tradeGroups.ts'

describe('items', () => {
  it('converts drafts to line items with deductions as negative quantities', () => {
    const draft = { ...blankItem('木作'), name: '取消書櫃', quantity: '2', unitPrice: '15000', deduction: true }
    const { items, error } = toLineItems([draft])
    expect(error).toBe('')
    expect(items[0].quantityMilli).toBe(-2000)
    expect(draftAmount(draft)).toBe(-30000)
  })

  it('keeps the room of an item through saving, loading and duplicating', () => {
    const draft = { ...blankItem('油漆'), name: '乳膠漆', unitPrice: '1200', space: ' 主臥 ' }
    const { items } = toLineItems([draft, { ...draft, space: '' }])
    expect(items.map((item) => item.space)).toEqual(['主臥', undefined])
    expect(duplicateItem(toDraftItems(items)[0]).space).toBe('主臥')
  })

  it('keeps the usual price of a line lowered for one client only while it is the same product and still lower', () => {
    const saved = { trade: '泥作', name: '貼磚', unit: '坪', quantityMilli: 1000, unitPrice: 4500, unitCost: 2700, brandModel: '', note: '', usualPrice: 5000, usualCost: 3000 }
    const [draft] = toDraftItems([saved])
    const sent = (change: object) => toLineItems([{ ...draft, ...change }]).items[0]
    expect(sent({})).toEqual(saved)
    expect(sent({ unitPrice: '4000' })).toMatchObject({ usualPrice: 5000 })
    for (const change of [{ unitPrice: '5000' }, { unitPrice: '5200' }, { name: '貼壁磚' }, { brandModel: '國產' }]) {
      expect(sent(change)).not.toHaveProperty('usualPrice')
    }
    expect(sent({ unitCost: '2800' })).not.toHaveProperty('usualCost')
  })

  it('reports the first invalid item', () => {
    const ok = { ...blankItem(), name: '油漆', unitPrice: '1200' }
    const bad = { ...blankItem(), name: '天花板', quantity: '0', unitPrice: '3800' }
    expect(toLineItems([ok, bad]).error).toBe('第 2 項：數量要大於 0，最多三位小數')
  })

  it('names only the missing fields of an item', () => {
    const ok = { ...blankItem(), name: '油漆', unitPrice: '1200' }
    expect(toLineItems([ok, { ...blankItem(), unitPrice: '100' }]).error).toBe('第 2 項缺名稱')
    expect(toLineItems([{ ...ok, unit: ' ' }]).error).toBe('第 1 項缺單位')
    expect(toLineItems([{ ...blankItem(), unit: '', unitPrice: '100' }]).error).toBe('第 1 項缺名稱與單位')
  })

  it('skips untouched blank items on save and keeps the on-screen numbers in errors', () => {
    const blank = blankItem('木作')
    const ok = { ...blankItem(), name: '油漆', unitPrice: '1200' }
    const nameless = { ...blankItem(), unitPrice: '500' }
    expect(toLineItems([blank, ok, { ...blankItem(), unit: '' }])).toEqual({ items: toLineItems([ok]).items, error: '' })
    expect(toLineItems([blank, ok, nameless])).toEqual({ items: [], error: '第 3 項缺名稱', invalid: { key: nameless.key, field: 'name' } })
  })

  it('points at the field that blocks saving', () => {
    const ok = { ...blankItem(), name: '油漆', unitPrice: '1200' }
    expect(itemProblem(ok)).toBeNull()
    expect(itemProblem({ ...ok, unit: '' })?.field).toBe('unit')
    expect(itemProblem({ ...ok, quantity: '0' })?.field).toBe('quantity')
    expect(itemProblem({ ...ok, unitPrice: '12.5' })?.field).toBe('unitPrice')
    expect(itemProblem({ ...ok, unitCost: 'abc' })?.field).toBe('unitCost')
    expect(toLineItems([{ ...blankItem(), unitCost: '800' }]).invalid?.field).toBe('name')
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
    expect(followsSiteOrder(items)).toBe(true)
    expect(followsSiteOrder(orderByTrade(items))).toBe(true)
  })

  it('orders trades by site construction order, matching trade keywords', () => {
    const trades = ['清潔', '系統櫃', '油漆工程', '水電工程', '木作', '防水', '泥作', '保護', '拆除工程', '燈具', '電器']
    const items = trades.map((trade, n) => ({ trade, n }))
    expect(orderByTrade(items).map((i) => i.trade)).toEqual(['保護', '拆除工程', '水電工程', '泥作', '防水', '木作', '油漆工程', '系統櫃', '燈具', '電器', '清潔'])
    expect(followsSiteOrder([{ trade: '水電' }, { trade: '拆除' }])).toBe(false)
  })

  it('puts unknown trades before 清潔 in their first-appearance order', () => {
    const items = [{ trade: '清潔' }, { trade: '窗簾' }, { trade: '木作' }, { trade: '' }, { trade: '冷氣' }, { trade: '拆除' }]
    expect(orderByTrade(items).map((i) => i.trade)).toEqual(['拆除', '木作', '窗簾', '', '冷氣', '清潔'])
  })

  const named = (trade: string, name: string) => ({ ...blankItem(trade), name })
  const names = (items: { name: string }[]) => items.map((item) => item.name)

  it('puts lines of a new trade where the trade belongs on site', () => {
    const quoted = [named('拆除', '拆除A'), named('油漆', '油漆A'), named('清潔', '清潔A')]
    const added = [named('泥作', '貼磚A'), named('泥水工程', '貼磚B'), named('窗簾', '窗簾A'), named('油漆工程', '油漆B'), named('保護', '保護A')]
    expect(names(insertInSiteOrder(quoted, added))).toEqual(['保護A', '拆除A', '貼磚A', '貼磚B', '油漆A', '油漆B', '窗簾A', '清潔A'])
  })

  it('never moves a line the designer already placed', () => {
    const quoted = [named('清潔', '清潔A'), named('水電', '水電A'), named('油漆', '油漆A'), named('水電', '水電B'), blankItem()]
    const placed = insertInSiteOrder(quoted, [named('泥作', '貼磚A'), named('水電', '水電C')])
    expect(names(placed)).toEqual(['清潔A', '水電A', '貼磚A', '油漆A', '水電B', '水電C'])
    expect(names(insertInSiteOrder([named('清潔', '清潔A'), named('燈具', '燈具A')], [named('拆除', '拆除A')]))).toEqual(['拆除A', '清潔A', '燈具A'])
    expect(groupByTrade(placed.map((item) => ({ ...item, amount: 0 }))).map((group) => group.trade)).toEqual(['清潔', '水電', '泥作', '油漆'])
  })

  it('numbers sections in site order once items are ordered', () => {
    const line = (trade: string) => ({ trade, amount: 1 })
    const groups = groupByTrade(orderByTrade([line('水電'), line('拆除'), line('水電')]))
    expect(groups.map((g, i) => `${sectionNumber(i)}、${tradeHeading(g.trade)}`)).toEqual(['一、拆除工程', '二、水電工程'])
  })

  it('leaves the price blank for unpriced catalog items', () => {
    const starter = { id: 2, trade: '拆除', name: '地坪磁磚打除', unit: '坪', unitPrice: 0, brandModel: '', unitCost: 0, useCount: 0 }
    expect(fromCatalog(starter).unitPrice).toBe('')
  })

  it('starts per-ping catalog items at the case area', () => {
    const catalogItem = { id: 1, trade: '油漆', name: '乳膠漆', unit: '坪', unitPrice: 1200, brandModel: '', unitCost: 0, useCount: 1 }
    expect(fromCatalog(catalogItem, 32.5).quantity).toBe('32.5')
    expect(fromCatalog(catalogItem).quantity).toBe('1')
    expect(fromCatalog({ ...catalogItem, unit: '式' }, 32.5).quantity).toBe('1')
  })

  it('leaves demolition and wall items off the case area', () => {
    const catalogItem = { id: 1, trade: '拆除', name: '', unit: '坪', unitPrice: 0, brandModel: '', unitCost: 0, useCount: 0 }
    for (const name of ['地坪磁磚打除', '隔間牆拆除', '舊天花板拆除', '砌磚牆', '壁面粉光']) {
      expect(fromCatalog({ ...catalogItem, name }, 28).quantity).toBe('1')
    }
    for (const name of ['地坪整平', '天花板乳膠漆', '地面保護工程']) {
      expect(fromCatalog({ ...catalogItem, name }, 28).quantity).toBe('28')
    }
  })
})

describe('draftMargin', () => {
  const draft = (unitPrice: string, unitCost: string, quantity = '1') => ({ ...blankItem(), name: 'x', unitPrice, unitCost, quantity })

  it('computes margin after the discount and counts items without cost', () => {
    const margin = draftMargin([draft('10000', '7000'), draft('5000', ''), draft('3000', '2000', '2')], 1000)
    expect(margin).toEqual({ revenue: 20000, cost: 11000, missingCost: 1, missingTrades: [''], unpriced: 0 })
  })

  it('waits for the price of an item before counting its cost as a loss', () => {
    expect(draftMargin([draft('10000', '7000'), draft('', '5000'), draft('0', '300')])).toMatchObject({ revenue: 10000, cost: 7300, unpriced: 1 })
  })

  it('has no cost until some cost is filled', () => {
    expect(draftMargin([draft('10000', '')])).toMatchObject({ cost: 0, missingCost: 1 })
  })
})

describe('item cost conversion', () => {
  it('sends a cost only when filled and rejects bad costs', () => {
    const base = { ...blankItem(), name: '櫃子', unitPrice: '6500' }
    expect(toLineItems([{ ...base, unitCost: '4800' }]).items[0].unitCost).toBe(4800)
    expect('unitCost' in toLineItems([{ ...base, unitCost: '' }]).items[0]).toBe(false)
    expect(toLineItems([{ ...base, unitCost: '-1' }]).error).toBe('第 1 項：成本單價要是整數元')
  })
})

describe('unpriced items', () => {
  it('counts named items with a blank price but not untouched blanks or a typed 0', () => {
    const drafts = [
      blankItem(),
      { ...blankItem('保護'), name: '地面保護工程' },
      { ...blankItem('清潔'), name: '細清', unitPrice: '0' },
      { ...blankItem('拆除'), name: '廢棄物清運', unitPrice: ' ' },
    ]
    expect(drafts.map(isUnpriced)).toEqual([false, true, false, true])
    const entries = unpricedItems(drafts)
    expect(entries.map((entry) => entry.label)).toEqual(['第 2 項「地面保護工程」', '第 4 項「廢棄物清運」'])
    expect(entries[0].key).toBe(drafts[1].key)
    expect(unpricedMessage(entries)).toBe('還有 2 項未填單價：第 2 項「地面保護工程」、第 4 項「廢棄物清運」。填好單價才能儲存或送出。')
    expect(unpricedMessage([])).toBe('')
  })

  it('lists the first five and says how many in total', () => {
    const drafts = Array.from({ length: 7 }, (_, index) => ({ ...blankItem(), name: `項目${index + 1}` }))
    expect(unpricedMessage(unpricedItems(drafts))).toContain('第 5 項「項目5」 等 7 項。')
  })
})
