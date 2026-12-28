import { describe, expect, it } from 'vitest'
import type { CatalogItem, DoorInput } from '../api/types.ts'
import { doorCatalogOptions, doorQuote, doorsForQuote } from './doorQuote.ts'
import { blankDoor } from './doors.ts'
import { duplicateItem, toDraftItems, toLineItems } from './items.ts'
import { applyChanges, applyPlans, changesSince, planFor } from './listQuote.ts'

const door = (space: string, change: Partial<DoorInput> = {}): DoorInput => ({ ...blankDoor(space), ...change })
let nextId = 0
const item = (trade: string, name: string, unit: string): CatalogItem => {
  nextId += 1
  return { id: nextId, trade, name, unit, unitPrice: 12000, brandModel: '', unitCost: 0, useCount: 0 }
}

describe('doorQuote', () => {
  it('counts doors by kind and leaves out what the client only asked for', () => {
    const { counts } = doorsForQuote([door('主臥'), door('次臥', { quantity: 2 }), door('主浴'), door('全室', { kind: '業主想加' })])
    expect(counts.map(({ kind, count, unit }) => [kind, count, unit])).toEqual([['房間門', 3, '樘'], ['浴室門', 1, '樘']])
    expect(doorQuote.detailText(counts[0])).toBe('主臥 1 樘、次臥 2 樘')
  })

  it('offers interior doors, not windows, painting, removal or cabinet doors', () => {
    const general = item('木作', '木作門片及門框', '樘')
    const barn = item('木作', '穀倉門含軌道', '樘')
    const catalog = [general, barn, item('鋁窗', '陽台門', '樘'), item('油漆', '門片噴漆', '樘'), item('拆除', '拆除木門', '樘'), item('木作', '木作櫃門片', '片')]
    expect(doorCatalogOptions('穀倉門', catalog)).toEqual([barn, general])
    expect(doorCatalogOptions('房間門', catalog)).toEqual([general])
  })

  it('carries the count into a draft line, and updates it when the list changes', () => {
    const { counts } = doorsForQuote([door('主臥'), door('次臥')])
    const [line] = applyPlans(doorQuote, [], [planFor(doorQuote, counts[0], { price: '12000' }, [], [])])
    expect(line).toMatchObject({ trade: '木作', name: '房間門', unit: '樘', quantity: '2', unitPrice: '12000', door: { kind: '房間門', count: 2 } })
    const { items } = toLineItems([line])
    expect(items).toMatchObject([{ doorKind: '房間門', doorCount: 2, listDetail: '主臥 1 樘、次臥 1 樘' }])
    const saved = toDraftItems(items)
    expect(changesSince(doorQuote, saved, counts)).toEqual([])
    const moved = changesSince(doorQuote, saved, doorsForQuote([door('主臥'), door('書房')]).counts)
    expect(moved.map(doorQuote.changeText)).toEqual(['房間門：數量不變，現在是 主臥 1 樘、書房 1 樘'])
    const changes = changesSince(doorQuote, saved, doorsForQuote([door('主臥'), door('次臥'), door('書房')]).counts)
    expect(changes.map(doorQuote.changeText)).toEqual(['房間門：原本 2 樘（報價寫 2 樘），現在 3 樘'])
    expect(applyChanges(doorQuote, saved, changes).map(({ quantity }) => quantity)).toEqual(['3'])
    expect(duplicateItem(line).door).toBeUndefined()
  })
})
