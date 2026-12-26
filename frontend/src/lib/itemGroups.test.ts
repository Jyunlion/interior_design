import { describe, expect, it } from 'vitest'
import { canMove, groupItems, matchesSearch, moveInSection, moveSection, settleHeld } from './itemGroups.ts'
import { blankItem, sectionOf, toLineItems, type DraftItem } from './items.ts'
import { groupByTrade } from './tradeGroups.ts'

const named = (trade: string, name: string, patch: Partial<DraftItem> = {}): DraftItem => ({ ...blankItem(trade), name, unitPrice: '1000', ...patch })
const names = (items: DraftItem[]) => items.map(({ name }) => name)

describe('item groups', () => {
  it('groups by trade in the order the client sees, whatever the order of the lines', () => {
    const items = [named('木作', '天花板'), named('拆除', '拆地磚'), named(' 木作 ', '電視櫃', { quantity: '2' }), named('', '雜項')]
    const groups = groupItems(items)
    const client = groupByTrade(toLineItems(items).items.map((item) => ({ ...item, amount: 0 })))
    expect(groups.map(({ items: members }) => names(members))).toEqual(client.map(({ items: members }) => members.map(({ name }) => name)))
    expect(groups.map(({ count, subtotal }) => [count, subtotal])).toEqual([
      [2, 3000],
      [1, 1000],
      [1, 1000],
    ])
  })

  it('counts what is still missing and leaves an untouched blank out of the count', () => {
    const [group] = groupItems([named('木作', '天花板', { unitPrice: '' }), named('木作', '木地板', { quantity: '' }), blankItem('木作')])
    expect(group).toMatchObject({ count: 2, unpriced: 1, withoutQuantity: 1 })
  })

  it('holds the item being edited in its old trade and files it once settled', () => {
    const wall = named('泥作', '浴室壁磚')
    const items = [wall, named('泥作', '地磚'), named('木作', '天花板')]
    const held = { key: wall.key, section: sectionOf(wall) }
    const changed = items.with(0, { ...wall, trade: '木作' })
    expect(groupItems(changed, held).map(({ items: members }) => names(members))).toEqual([['浴室壁磚', '地磚'], ['天花板']])
    expect(names(settleHeld(changed, held))).toEqual(['地磚', '天花板', '浴室壁磚'])
    expect(settleHeld(items, held)).toBe(items)
  })

  it('moves an item only within its trade, past lines of other trades', () => {
    const items = [named('木作', 'A'), named('拆除', 'B'), named('木作', 'C')]
    expect(canMove(items, items[0].key, -1)).toBe(false)
    expect(canMove(items, items[1].key, 1)).toBe(false)
    expect(names(moveInSection(items, items[2].key, -1))).toEqual(['C', 'B', 'A'])
    expect(moveInSection(items, items[0].key, -1)).toBe(items)
  })

  it('moves a whole trade and keeps the order inside each', () => {
    const items = [named('木作', 'A'), named('拆除', 'B'), named('木作', 'C')]
    expect(names(moveSection(items, '拆除', -1))).toEqual(['B', 'A', 'C'])
    expect(moveSection(items, '木作', -1)).toBe(items)
  })

  it('searches name, trade, room and spec', () => {
    const item = named('水電', '插座新增', { space: '主臥', brandModel: 'Panasonic' })
    expect(['插座', '水電', '主臥', 'panasonic'].map((query) => matchesSearch(item, query))).toEqual([true, true, true, true])
    expect(matchesSearch(item, '油漆')).toBe(false)
  })
})
