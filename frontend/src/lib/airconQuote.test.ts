import { describe, expect, it } from 'vitest'
import type { AirconInput, CatalogItem } from '../api/types.ts'
import { airconCatalogOptions, airconQuote, airconsForQuote } from './airconQuote.ts'
import { blankAircon } from './aircons.ts'
import { duplicateItem, toDraftItems, toLineItems } from './items.ts'
import { applyChanges, applyPlans, changesSince, planFor } from './listQuote.ts'

const aircon = (space: string, change: Partial<AirconInput> = {}): AirconInput => ({ ...blankAircon(space), coolingW: 3600, ...change })
let nextId = 0
const item = (trade: string, name: string, unit = '台'): CatalogItem => {
  nextId += 1
  return { id: nextId, trade, name, unit, unitPrice: 32000, brandModel: '', unitCost: 0, useCount: 0 }
}

describe('airconQuote', () => {
  it('counts by kind and size, and leaves out what the client only asked for', () => {
    const { counts } = airconsForQuote([aircon('主臥'), aircon('次臥', { quantity: 2 }), aircon('客廳', { kind: '吊隱式', coolingW: 7200 }), aircon('書房', { coolingW: null }), aircon('全室', { kind: '業主想加' })])
    expect(counts.map(({ kind, count, unit }) => [kind, count, unit])).toEqual([['壁掛式 3.6 kW', 3, '台'], ['吊隱式 7.2 kW', 1, '台'], ['壁掛式', 1, '台']])
    expect(airconQuote.detailText(counts[0])).toBe('主臥 1 台、次臥 2 台')
  })

  it('offers air conditioners, not removal, pipes or cleaning', () => {
    const general = item('空調', '分離式冷氣')
    const exact = item('空調', '壁掛式冷氣 3.6 kW')
    const catalog = [general, exact, item('空調', '冷氣銅管配管', '式'), item('拆除', '拆除舊冷氣'), item('空調', '冷氣清洗'), item('水電', '冷氣專用迴路')]
    expect(airconCatalogOptions('壁掛式 3.6 kW', catalog)).toEqual([exact, general])
  })

  it('carries the count into a draft line, and updates it when the list changes', () => {
    const { counts } = airconsForQuote([aircon('主臥'), aircon('次臥')])
    const [line] = applyPlans(airconQuote, [], [planFor(airconQuote, counts[0], { price: '32000' }, [], [])])
    expect(line).toMatchObject({ trade: '空調', name: '壁掛式 3.6 kW', unit: '台', quantity: '2', unitPrice: '32000', aircon: { kind: '壁掛式 3.6 kW', count: 2 } })
    const { items } = toLineItems([line])
    expect(items).toMatchObject([{ airconKind: '壁掛式 3.6 kW', airconCount: 2, listDetail: '主臥 1 台、次臥 1 台' }])
    const saved = toDraftItems(items)
    expect(changesSince(airconQuote, saved, counts)).toEqual([])
    const changes = changesSince(airconQuote, saved, airconsForQuote([aircon('主臥'), aircon('次臥', { coolingW: 2800 })]).counts)
    expect(changes.map(airconQuote.changeText)).toContain('壁掛式 3.6 kW：原本 2 台（報價寫 2 台），現在 1 台')
    expect(applyChanges(airconQuote, saved, changes)[0].quantity).toBe('1')
    expect(duplicateItem(line).aircon).toBeUndefined()
  })
})
